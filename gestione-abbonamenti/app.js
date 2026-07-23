'use strict';

/* =========================================================
   Gestione Abbonamenti — logica applicativa
   Persistenza: localStorage (solo su questo dispositivo)
   ========================================================= */

const STORAGE_KEY = 'gestione-abbonamenti:v1';
const CHECK_INTERVAL_MS = 30 * 60 * 1000; // ricontrolla scadenze ogni 30 minuti a app aperta

const DURATION_LABELS = {
  settimanale: 'Settimanale',
  mensile: 'Mensile',
  trimestrale: 'Trimestrale',
  semestrale: 'Semestrale',
  annuale: 'Annuale',
  personalizzato: 'Personalizzato',
};

const DURATION_TO_ANNUAL_FACTOR = {
  settimanale: 52,
  mensile: 12,
  trimestrale: 4,
  semestrale: 2,
  annuale: 1,
};

const DEFAULT_COLORS = ['#4f46e5', '#e11d48', '#0891b2', '#16a34a', '#d97706', '#7c3aed', '#db2777'];

const DEFAULT_STATE = {
  settings: {
    notificationsEnabled: true,
    soundEnabled: true,
    selectedSound: 'campanella',
    volume: 0.8,
    reminderDays: 3,
  },
  trees: [],
};

/* ---------------- Stato & persistenza ---------------- */

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredCloneSafe(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
      trees: Array.isArray(parsed.trees) ? parsed.trees : [],
    };
  } catch (err) {
    console.error('Impossibile leggere i dati salvati, si riparte da zero.', err);
    return structuredCloneSafe(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}

let state = loadState();

/* ---------------- Utility ---------------- */

function uid() {
  return 't-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function formatCurrency(value) {
  const n = Number(value);
  if (!isFinite(n)) return '—';
  return n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
}

function formatDateDisplay(isoDate) {
  if (!isoDate) return 'Non impostata';
  const d = new Date(isoDate + 'T00:00:00');
  if (isNaN(d.getTime())) return 'Non impostata';
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function daysUntil(isoDate) {
  if (!isoDate) return null;
  const target = new Date(isoDate + 'T00:00:00');
  if (isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function computeAnnualCost(fields) {
  const costo = Number(fields.costo) || 0;
  if (fields.durata === 'personalizzato') {
    const giorni = Number(fields.durataGiorniCustom) || 0;
    if (giorni <= 0) return 0;
    return costo * (365 / giorni);
  }
  const factor = DURATION_TO_ANNUAL_FACTOR[fields.durata] || 1;
  return costo * factor;
}

function getAnnualCost(tree) {
  if (tree.fields.costoAnnualeAuto === false && tree.fields.costoAnnualeManuale != null) {
    return Number(tree.fields.costoAnnualeManuale);
  }
  return computeAnnualCost(tree.fields);
}

/* ---------------- Modello albero ---------------- */

function createTree(name) {
  const color = DEFAULT_COLORS[state.trees.length % DEFAULT_COLORS.length];
  return {
    id: uid(),
    name: name || 'Nuovo abbonamento',
    color,
    pinned: false,
    expanded: true,
    createdAt: Date.now(),
    lastNotifiedDate: null,
    fields: {
      scadenza: '',
      costo: 0,
      durata: 'mensile',
      durataGiorniCustom: 30,
      costoAnnualeAuto: true,
      costoAnnualeManuale: null,
    },
  };
}

function findTree(id) {
  return state.trees.find((t) => t.id === id);
}

function deleteTree(id) {
  state.trees = state.trees.filter((t) => t.id !== id);
  saveState();
  render();
}

/* ---------------- Rendering ---------------- */

const treeListEl = document.getElementById('tree-list');
const pinnedListEl = document.getElementById('pinned-list');
const pinnedSectionEl = document.getElementById('pinned-section');
const allSectionTitleEl = document.getElementById('all-section-title');
const emptyStateEl = document.getElementById('empty-state');
const cardTemplate = document.getElementById('tree-card-template');

function render() {
  const hasTrees = state.trees.length > 0;
  emptyStateEl.classList.toggle('hidden', hasTrees);

  const pinned = state.trees.filter((t) => t.pinned);
  const others = state.trees.filter((t) => !t.pinned);

  pinnedSectionEl.classList.toggle('hidden', pinned.length === 0);
  pinnedListEl.innerHTML = '';
  pinned.forEach((tree) => pinnedListEl.appendChild(buildTreeCard(tree)));

  allSectionTitleEl.textContent = pinned.length ? 'Altri abbonamenti' : 'Tutti gli abbonamenti';
  treeListEl.innerHTML = '';
  others.forEach((tree) => treeListEl.appendChild(buildTreeCard(tree)));
}

function buildTreeCard(tree) {
  const node = cardTemplate.content.firstElementChild.cloneNode(true);
  node.dataset.treeId = tree.id;
  node.classList.toggle('is-expanded', !!tree.expanded);

  node.querySelector('.tree-card__color-dot').style.background = tree.color;
  const nameInput = node.querySelector('.tree-card__name');
  nameInput.value = tree.name;

  const badge = node.querySelector('.tree-card__badge');
  applyDeadlineBadge(badge, tree.fields.scadenza);

  const pinBtn = node.querySelector('.tree-card__pin');
  pinBtn.classList.toggle('is-pinned', !!tree.pinned);
  pinBtn.title = tree.pinned ? 'Rimuovi dai fissati' : 'Fissa in alto';

  const colorInput = node.querySelector('.tree-card__color-input');
  colorInput.value = tree.color;

  // --- branch: scadenza ---
  bindDateBranch(node, tree);
  // --- branch: costo ---
  bindCostoBranch(node, tree);
  // --- branch: durata ---
  bindDurataBranch(node, tree);
  // --- branch: costo annuale ---
  bindCostoAnnualeBranch(node, tree);

  // --- header interactions ---
  node.querySelector('.tree-card__toggle').addEventListener('click', () => {
    tree.expanded = !tree.expanded;
    node.classList.toggle('is-expanded', tree.expanded);
    saveState();
  });

  nameInput.addEventListener('change', () => {
    tree.name = nameInput.value.trim() || 'Nuovo abbonamento';
    nameInput.value = tree.name;
    saveState();
  });
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') nameInput.blur();
  });

  pinBtn.addEventListener('click', () => {
    tree.pinned = !tree.pinned;
    saveState();
    render();
  });

  colorInput.addEventListener('input', () => {
    tree.color = colorInput.value;
    node.querySelector('.tree-card__color-dot').style.background = tree.color;
    saveState();
  });

  node.querySelector('.tree-card__delete').addEventListener('click', () => {
    if (confirm(`Eliminare l'albero "${tree.name}"? L'operazione non è reversibile.`)) {
      deleteTree(tree.id);
    }
  });

  return node;
}

function applyDeadlineBadge(badge, scadenza) {
  const days = daysUntil(scadenza);
  if (days === null) {
    badge.textContent = 'Nessuna scadenza';
    badge.className = 'tree-card__badge';
    return;
  }
  badge.className = 'tree-card__badge';
  if (days < 0) {
    badge.textContent = `Scaduto ${Math.abs(days)}g fa`;
    badge.classList.add('badge--danger');
  } else if (days === 0) {
    badge.textContent = 'Scade oggi';
    badge.classList.add('badge--danger');
  } else if (days <= state.settings.reminderDays) {
    badge.textContent = `Scade in ${days}g`;
    badge.classList.add('badge--warn');
  } else {
    badge.textContent = `Scade in ${days}g`;
    badge.classList.add('badge--ok');
  }
}

/* Helper: turns a branch row into an inline-editable field with
   generic display <-> edit toggling on click / blur / Enter / Escape. */
function makeEditable(branchEl, { getDisplay, getInputValue, setInputValue, applyValue, inputSelector = '[data-role="edit"]' }) {
  const display = branchEl.querySelector('[data-role="display"]');
  const input = branchEl.querySelector(inputSelector);

  function refreshDisplay() {
    display.textContent = getDisplay();
  }
  refreshDisplay();

  function enterEdit() {
    setInputValue(input);
    display.classList.add('hidden');
    input.classList.remove('hidden');
    input.focus();
    if (input.select) input.select();
  }

  function exitEdit(commit) {
    if (commit) applyValue(getInputValue(input));
    input.classList.add('hidden');
    display.classList.remove('hidden');
    refreshDisplay();
  }

  display.addEventListener('click', enterEdit);
  input.addEventListener('blur', () => exitEdit(true));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') exitEdit(false);
  });
  if (input.tagName === 'SELECT') {
    input.addEventListener('change', () => exitEdit(true));
  }

  return { refreshDisplay };
}

function bindDateBranch(node, tree) {
  const branch = node.querySelector('.branch[data-field="scadenza"]');
  makeEditable(branch, {
    getDisplay: () => {
      const days = daysUntil(tree.fields.scadenza);
      const dateStr = formatDateDisplay(tree.fields.scadenza);
      if (days === null) return dateStr;
      return `${dateStr} (${days >= 0 ? `in ${days}g` : `${Math.abs(days)}g fa`})`;
    },
    getInputValue: (input) => input.value,
    setInputValue: (input) => { input.value = tree.fields.scadenza || ''; },
    applyValue: (value) => {
      tree.fields.scadenza = value;
      tree.lastNotifiedDate = null; // permette una nuova notifica se la scadenza cambia
      saveState();
      node.querySelector('.tree-card__badge') && applyDeadlineBadge(node.querySelector('.tree-card__badge'), tree.fields.scadenza);
      refreshAnnualDisplayFor(node, tree);
    },
  });
}

function bindCostoBranch(node, tree) {
  const branch = node.querySelector('.branch[data-field="costo"]');
  const { refreshDisplay } = makeEditable(branch, {
    getDisplay: () => `${formatCurrency(tree.fields.costo)} / ${DURATION_LABELS[tree.fields.durata] || ''}`.trim(),
    getInputValue: (input) => parseFloat(input.value) || 0,
    setInputValue: (input) => { input.value = tree.fields.costo; },
    applyValue: (value) => {
      tree.fields.costo = value;
      saveState();
      refreshAnnualDisplayFor(node, tree);
    },
  });
  node._refreshCosto = refreshDisplay;
}

function bindDurataBranch(node, tree) {
  const branch = node.querySelector('.branch[data-field="durata"]');
  const daysInput = branch.querySelector('[data-role="edit-days"]');

  function updateDaysVisibility() {
    daysInput.classList.toggle('hidden', tree.fields.durata !== 'personalizzato');
  }

  const { refreshDisplay } = makeEditable(branch, {
    getDisplay: () => {
      if (tree.fields.durata === 'personalizzato') {
        return `Personalizzato — ogni ${tree.fields.durataGiorniCustom || 0} giorni`;
      }
      return DURATION_LABELS[tree.fields.durata] || '';
    },
    getInputValue: (input) => input.value,
    setInputValue: (input) => { input.value = tree.fields.durata; updateDaysVisibility(); },
    applyValue: (value) => {
      tree.fields.durata = value;
      updateDaysVisibility();
      saveState();
      refreshAnnualDisplayFor(node, tree);
      if (node._refreshCosto) node._refreshCosto();
    },
  });

  daysInput.addEventListener('change', () => {
    tree.fields.durataGiorniCustom = parseInt(daysInput.value, 10) || 1;
    saveState();
    refreshDisplay();
    refreshAnnualDisplayFor(node, tree);
  });

  updateDaysVisibility();
  node._refreshDurata = refreshDisplay;
}

function bindCostoAnnualeBranch(node, tree) {
  const branch = node.querySelector('.branch[data-field="costoAnnuale"]');
  const autoToggle = branch.querySelector('[data-role="auto-toggle"]');

  function updateAutoToggleLabel() {
    autoToggle.textContent = tree.fields.costoAnnualeAuto ? 'Automatico' : 'Manuale';
  }
  updateAutoToggleLabel();

  const { refreshDisplay } = makeEditable(branch, {
    getDisplay: () => formatCurrency(getAnnualCost(tree)),
    getInputValue: (input) => parseFloat(input.value) || 0,
    setInputValue: (input) => { input.value = getAnnualCost(tree).toFixed(2); },
    applyValue: (value) => {
      tree.fields.costoAnnualeManuale = value;
      tree.fields.costoAnnualeAuto = false;
      updateAutoToggleLabel();
      saveState();
    },
  });

  autoToggle.addEventListener('click', () => {
    tree.fields.costoAnnualeAuto = !tree.fields.costoAnnualeAuto;
    if (tree.fields.costoAnnualeAuto) tree.fields.costoAnnualeManuale = null;
    updateAutoToggleLabel();
    saveState();
    refreshDisplay();
  });

  node._refreshAnnuale = refreshDisplay;
}

function refreshAnnualDisplayFor(node, tree) {
  if (tree.fields.costoAnnualeAuto && node._refreshAnnuale) node._refreshAnnuale();
}

/* ---------------- Azioni globali ---------------- */

document.getElementById('btn-new-tree').addEventListener('click', () => {
  const name = prompt('Nome del nuovo abbonamento (es. Netflix, Spotify, Palestra…):', 'Nuovo abbonamento');
  if (name === null) return;
  const tree = createTree(name.trim());
  state.trees.unshift(tree);
  saveState();
  render();
});

/* ---------------- Impostazioni ---------------- */

const settingsOverlay = document.getElementById('settings-overlay');
const toggleNotifications = document.getElementById('toggle-notifications');
const inputReminderDays = document.getElementById('input-reminder-days');
const toggleSound = document.getElementById('toggle-sound');
const selectSound = document.getElementById('select-sound');
const inputVolume = document.getElementById('input-volume');
const notificationStatusEl = document.getElementById('notification-permission-status');

function openSettings() {
  toggleNotifications.checked = state.settings.notificationsEnabled;
  inputReminderDays.value = state.settings.reminderDays;
  toggleSound.checked = state.settings.soundEnabled;
  selectSound.value = state.settings.selectedSound;
  inputVolume.value = state.settings.volume;
  updateNotificationStatusText();
  settingsOverlay.classList.remove('hidden');
}
function closeSettings() { settingsOverlay.classList.add('hidden'); }

document.getElementById('btn-settings').addEventListener('click', openSettings);
document.getElementById('btn-close-settings').addEventListener('click', closeSettings);
settingsOverlay.addEventListener('click', (e) => { if (e.target === settingsOverlay) closeSettings(); });

toggleNotifications.addEventListener('change', () => {
  state.settings.notificationsEnabled = toggleNotifications.checked;
  saveState();
});
inputReminderDays.addEventListener('change', () => {
  state.settings.reminderDays = Math.max(0, parseInt(inputReminderDays.value, 10) || 0);
  saveState();
  render();
});
toggleSound.addEventListener('change', () => {
  state.settings.soundEnabled = toggleSound.checked;
  saveState();
});
selectSound.addEventListener('change', () => {
  state.settings.selectedSound = selectSound.value;
  saveState();
});
inputVolume.addEventListener('input', () => {
  state.settings.volume = parseFloat(inputVolume.value);
  saveState();
});

document.getElementById('btn-preview-sound').addEventListener('click', () => {
  playSound(selectSound.value, parseFloat(inputVolume.value));
});

document.getElementById('btn-test-notification').addEventListener('click', () => {
  showAppNotification('Notifica di prova', 'Se la vedi (e la senti), tutto funziona correttamente. 🎉');
  if (state.settings.soundEnabled) playSound(state.settings.selectedSound, state.settings.volume);
});

document.getElementById('btn-enable-notifications').addEventListener('click', async () => {
  await requestNotificationPermission();
  updateNotificationStatusText();
});

function updateNotificationStatusText() {
  if (!('Notification' in window)) {
    notificationStatusEl.textContent = 'Il tuo browser non supporta le notifiche.';
    return;
  }
  const map = {
    granted: '✅ Notifiche del browser attive.',
    denied: '⛔ Notifiche bloccate: abilitale dalle impostazioni del browser.',
    default: 'Notifiche non ancora attivate.',
  };
  notificationStatusEl.textContent = map[Notification.permission] || '';
}

/* ---------------- Notifiche & suoni ---------------- */

async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') {
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }
  return Notification.permission;
}

async function showAppNotification(title, body) {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    // Fallback visibile in pagina se le notifiche non sono disponibili/consentite.
    alert(`${title}\n\n${body}`);
    return;
  }
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, { body, icon: 'icon.svg', badge: 'icon.svg' });
      return;
    }
  } catch (err) {
    console.warn('Service worker non disponibile, uso Notification diretta.', err);
  }
  new Notification(title, { body, icon: 'icon.svg' });
}

let audioCtx = null;
function getAudioContext() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  return audioCtx;
}

/* Suonerie sintetizzate via Web Audio API: sequenze di toni (nessun file binario). */
const SOUND_PATTERNS = {
  campanella: [
    { freq: 1318, duration: 0.15, type: 'sine' },
    { freq: 1568, duration: 0.25, type: 'sine' },
  ],
  ding: [
    { freq: 1760, duration: 0.35, type: 'triangle' },
  ],
  allerta: [
    { freq: 880, duration: 0.12, type: 'square' },
    { freq: 0, duration: 0.06, type: 'silence' },
    { freq: 880, duration: 0.12, type: 'square' },
    { freq: 0, duration: 0.06, type: 'silence' },
    { freq: 880, duration: 0.12, type: 'square' },
  ],
  marimba: [
    { freq: 523, duration: 0.14, type: 'sine' },
    { freq: 659, duration: 0.14, type: 'sine' },
    { freq: 784, duration: 0.22, type: 'sine' },
  ],
};

function playSound(name, volume = 0.8) {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  const pattern = SOUND_PATTERNS[name] || SOUND_PATTERNS.campanella;
  let t = ctx.currentTime;
  pattern.forEach((step) => {
    if (step.type !== 'silence' && step.freq > 0) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = step.type;
      osc.frequency.value = step.freq;
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + step.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + step.duration);
    }
    t += step.duration;
  });
}

/* Controlla tutte le scadenze e notifica quelle imminenti (una volta al giorno per albero). */
function checkDeadlines() {
  if (!state.settings.notificationsEnabled) return;
  const today = todayKey();
  let changed = false;

  state.trees.forEach((tree) => {
    const days = daysUntil(tree.fields.scadenza);
    if (days === null) return;
    const isImminent = days <= state.settings.reminderDays;
    if (isImminent && tree.lastNotifiedDate !== today) {
      const body = days < 0
        ? `Il pagamento di "${tree.name}" risulta scaduto ${Math.abs(days)} giorni fa (${formatDateDisplay(tree.fields.scadenza)}).`
        : days === 0
          ? `Il pagamento di "${tree.name}" scade oggi (${formatDateDisplay(tree.fields.scadenza)}). Importo: ${formatCurrency(tree.fields.costo)}.`
          : `Il pagamento di "${tree.name}" scade in ${days} giorni (${formatDateDisplay(tree.fields.scadenza)}). Importo: ${formatCurrency(tree.fields.costo)}.`;
      showAppNotification(`⏰ ${tree.name}`, body);
      if (state.settings.soundEnabled) playSound(state.settings.selectedSound, state.settings.volume);
      tree.lastNotifiedDate = today;
      changed = true;
    }
  });

  if (changed) saveState();
}

/* ---------------- Service worker (PWA, notifiche più affidabili) ---------------- */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => {
      console.warn('Registrazione service worker non riuscita.', err);
    });
  });
}

/* ---------------- Avvio ---------------- */

render();
updateNotificationStatusText();

// Controlla subito, poi periodicamente mentre l'app è aperta, e quando la tab ritorna visibile.
checkDeadlines();
setInterval(checkDeadlines, CHECK_INTERVAL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkDeadlines();
});

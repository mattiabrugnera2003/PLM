# 🌳 Gestione Abbonamenti

Applicazione web (PWA, funziona anche offline) per gestire i propri abbonamenti con
una vista **ad albero**, in stile Esplora File di Windows.

## Come si usa

1. Apri `index.html` in un browser (oppure ospitalo su GitHub Pages / un qualsiasi
   hosting statico).
2. Premi **➕ Nuovo abbonamento** per creare un nuovo albero (es. *Netflix*, *Spotify*,
   *Palestra*...).
3. Clicca sulla freccia ▶ per espandere l'albero e vedere i rami compilabili:
   - **Scadenza** — data del prossimo pagamento
   - **Costo** — importo per ciclo di pagamento
   - **Durata** — periodicità (settimanale, mensile, trimestrale, semestrale,
     annuale o personalizzata in giorni)
   - **Costo annuale** — calcolato automaticamente da Costo × Durata (puoi anche
     passare a un valore manuale con il pulsante *Automatico/Manuale*)
4. Clicca su un valore per modificarlo, premi **Invio** o clicca fuori per salvare.
5. Usa l'icona **📌** per fissare un albero in cima all'elenco.
6. Apri le **⚙️ Impostazioni** (in alto a destra) per:
   - attivare/disattivare le notifiche di scadenza
   - impostare quanti giorni di preavviso vuoi
   - scegliere la **suoneria** (tono di notifica), il volume e testarla
   - attivare le notifiche del browser e inviarne una di prova

## Notifiche di scadenza

Quando una scadenza è entro i "giorni di preavviso" impostati, l'app mostra una
notifica del browser (con suono, se abilitato) — al massimo una volta al giorno per
ogni abbonamento. Il controllo avviene all'apertura dell'app, ogni 30 minuti mentre
resta aperta in background e ogni volta che la finestra/tab torna in primo piano.

> **Nota:** le notifiche funzionano quando il browser è aperto (anche in background,
> se il sistema operativo lo consente) o quando l'app è installata come PWA
> ("Aggiungi a schermata Home" / "Installa app"). Per ricevere notifiche anche a
> browser completamente chiuso servirebbe un servizio di *push* lato server, non
> incluso in questa versione 100% client-side.

## Dati e privacy

Tutti i dati (abbonamenti, impostazioni) sono salvati **solo in locale** nel
browser (`localStorage`) — nessun dato viene inviato a server esterni.

# Whist a dichiarazione – versione online

Gioco di carte da 3 a 10 giocatori (umani e/o bot) con tavoli privati su link.

Regole in breve: ogni turno si dichiara quante mani si faranno; il totale dichiarato non può uguagliare le mani del turno; si dà 10 + punti per mano se si azzecca, altrimenti si perdono punti per ogni mano di scarto. Il mazzo è senza 2 e 3 (44 carte); se servono più carte per via di giocatori e carte iniziali, si aggiungono prima i 3 e poi i 2 (a 10 giocatori il mazzo è completo).

## Prima di pubblicare: privacy
In `public/index.html` cerca la costante `PRIV` (all'inizio dello script) e compila titolare, email di contatto e regione dell'hosting: sono i dati dell'informativa privacy mostrata dal link "Privacy" nel menu. Finché restano le parentesi quadre compare un avviso di bozza. Controlla anche il testo con un consulente e, se usi Render, richiedi/accetta il loro accordo sul trattamento dei dati (DPA).

## Provarlo sul tuo computer
1. Installa Node.js (versione 18 o più recente).
2. In questa cartella: `npm install` e poi `npm start`.
3. Apri http://localhost:3000 — crea un tavolo e apri il link in un'altra scheda per giocare in due.

## Metterlo online (esempio con Render)
I nomi dei campi possono cambiare nel tempo: se qualcosa non torna, guarda la documentazione di Render.
1. Crea un account gratuito su GitHub e un nuovo repository; carica tutti i file di questa cartella (senza `node_modules`).
2. Crea un account su https://render.com e scegli **New → Web Service**, collegando il repository.
3. Impostazioni: **Runtime** Node · **Build Command** `npm install` · **Start Command** `npm start` · piano **Free**.
4. A fine deploy ottieni un indirizzo tipo `https://nomegioco.onrender.com`: aprilo, crea un tavolo e manda il link agli amici.

Note sul piano gratuito: dopo un po' senza visite il servizio si addormenta e il primo che apre il link aspetta circa un minuto.
Se il servizio viene riavviato, le partite in corso si interrompono.

## Come è fatto
- `server.js` – server Node (HTTP + WebSocket). Tiene tavoli e partite in memoria; ogni giocatore riceve solo le proprie carte.
- `public/engine.js` – regole e bot, usato anche dal browser per la modalità contro i bot.
- `public/index.html` – interfaccia (menu, lobby, tavolo, podio).
- Impostazioni (contro i bot e online, scelte dall'host): giocatori, carte iniziali, punti ±2/±3, tempo per mossa (di base nessuno), forza dei bot (facile / normale / esperto).
- Per provare velocemente le partite in locale: `WHIST_SPEED=0.05 npm start` accelera le pause del server.

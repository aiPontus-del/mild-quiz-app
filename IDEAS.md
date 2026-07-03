# Idéer / backlog — Mild Quiz

Kvarvarande förbättringsidéer från kodgranskningen 2026-07-03.
Klart: host-token på `host:resume`, keep-alive-ping från värdsidan (`/api/ping`),
avatarväljare (emoji + selfie) på join-skärmen, lösenordsskydd på `/admin` + quiz-API
(`ADMIN_PASSWORD`), validering av `player:answer`, "alla har svarat" räknar bara
anslutna spelare.

## Spelupplevelse

- **Sen anslutning** — låt spelare gå med mitt i pågående spel med 0 poäng
  (nu blockeras allt efter lobbyn: "Spelet har redan börjat").
- **Slumpat frågeurval** — t.ex. "kör 10 slumpade av 15" per quiz så samma quiz
  håller flera omgångar.
- **Fler frågetyper** — fritextsvar (tolerant matchning).
- **Felplatshållare för video** — en trasig videolänk ger idag bara en svart ruta
  på storbilden; bilder har redan en snygg platshållare via onError. Gör samma
  för `<video>` i `Media`-komponenten (ui.js).
- **YouTube/Vimeo-varning i admin** — videofältet kräver direktlänk till fil
  (.mp4). Varna direkt i editorn om URL:en innehåller youtube.com/youtu.be/vimeo.com,
  annars blir det svart ruta utan förklaring under spel.
- **Lagläge / lagstatistik** — spelare i lag, lagsnitt som poäng.
- **Resultathistorik** — spara slutresultat i Redis efter `game:over`
  (datum, quiz, topplista) och visa/exportera. Nu försvinner allt när rummet dör.

## Kodkvalitet / teknik

- **Tester** — `ioredis-mock` finns redan i devDependencies men inga testfiler.
  Bra kandidater: poängformeln (`basePoints`), `isCorrect`, shuffle-remappningen
  i `shuffledQuestion`, quiz-validering i `lib/quizzes-fs.js`.
- **Bryt ut spelmotorn ur `server.js`** — till t.ex. `lib/engine.js` så logiken
  blir testbar utan sockets.
- **`get(id)`-fallback** — `lib/quizzes-fs.js` faller tyst tillbaka på första quizet
  om id saknas; borde ge fel/varning så inte fel quiz startar.
- **Städa socket-lyssnare i `app/page.js`** — spelarsidan registrerar `s.on(...)` i
  useEffect utan cleanup (dubbla events i dev/strict mode).
- **`npm start` funkar inte på Windows** — `NODE_ENV=production node server.js`
  kräver cross-env eller sättas i koden.
- **Bild-data-URLs i Redis** — uppladdade bilder bäddas in i quiz-JSON; stora quiz
  kan slå i Upstash-gränser på gratisplanen. Överväg extern bildlagring eller
  hårdare nedskalning.
- **Automatisk bildhämtning per ämne** — (från ursprungliga handoffen) kräver
  bild-API + nyckel.
- **Auto-deploy från GitHub** — (från ursprungliga handoffen).

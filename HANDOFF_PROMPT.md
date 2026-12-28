# Överlämning: Mild Quiz

Det här är en fristående överlämning till den AI eller utvecklare som tar över Mild Quiz.
Läs hela filen innan du ändrar något. Uppgifterna är kontrollerade mot koden den 21 december 2026.

Projektägaren heter Pontus och skriver svenska. Gränssnittet är också på svenska.

## Vad det är

Mild Quiz är ett livequiz i Kahoot-stil med Milds formgivning. Värden visar `/host` på en
storbild, spelarna går med från mobilen med PIN eller QR-kod, utan inloggning. Quiz skapas och
redigeras i `/admin`.

| | |
|---|---|
| Sajt | https://mild-quiz.onrender.com |
| Kod | https://github.com/aiPontus-del/mild-quiz-app (publikt repo) |
| Hosting | Render, gratisplan, tjänsten `mild-quiz`, branch `main` |
| Datalagring | Upstash Redis |
| Teknik | Next.js 14 (App Router), React 18, Socket.IO 4.7, ioredis, ren JavaScript, Node 20 |

Projektet ligger i **repots rot**. Det finns ingen undermapp `mild-quiz/`.

## Regler

1. **Arbeta i en egen branch och öppna en pull request.** `main` är kopplad till produktion.
2. **Deploya inte under en quizkväll.** Alla anslutningar bryts när servern startar om.
3. **Skriv aldrig hemliga värden i kod, commits eller AI-chatten.** Repot är publikt.
4. **Kör `npm test` före varje pull request.**
5. **Fråga Pontus innan du raderar något i Upstash.** De egna quizen finns bara där.

## Kom igång lokalt

```bash
git clone https://github.com/aiPontus-del/mild-quiz-app.git
cd mild-quiz-app
npm install
npm run dev
```

Öppna http://localhost:3000/host i ett fönster och http://localhost:3000 i ett annat. Inga
miljövariabler behövs lokalt. Utan `REDIS_URL` skriver `/admin` ändringar direkt till
`quizzes/`, så kontrollera `git status` innan du committar.

`npm start` kräver att `npm run build` har körts och fungerar inte i Windows, eftersom
skriptet sätter `NODE_ENV` med Unix-syntax. `npm run dev` fungerar överallt.

## Miljövariabler

| Namn | Vad den gör | Om den saknas |
|---|---|---|
| `REDIS_URL` | Sparar egna quiz och pågående spel i Upstash | Allt hamnar i minnet och på Renders tillfälliga disk och försvinner vid omstart |
| `ADMIN_PASSWORD` | Lösenord till `/admin` och `/api/quizzes` | Vem som helst kan läsa facit och ändra quiz |
| `PORT` | Sätts automatiskt av Render | 3000 |
| `MQ_REDIS_MOCK` | `1` ger en låtsas-Redis i minnet, används av testerna | Används inte |

De skarpa värdena för `REDIS_URL` och `ADMIN_PASSWORD` sätts i Render, under tjänsten
`mild-quiz` och **Environment**. I `render.yaml` är `REDIS_URL` bortkommenterad och
`ADMIN_PASSWORD` nämns inte alls. Det betyder inte att de är avstängda.

`REDIS_URL` ska vara Upstash TCP-adress och börja med `rediss://`. Den ska inte ha citattecken
och inte vara REST-adressen som börjar med `https://`.

## Så hänger det ihop

```
server.js              HTTP-server, Socket.IO och hela spelmotorn
lib/store.js           Redis: rum och egna quiz
lib/quizzes-fs.js      Läser, validerar, sparar och raderar quiz
lib/admin-auth.js      Lösenordskontroll för quiz-API:t
lib/game.js            Svarsformernas färger (poängfunktionen här används inte)
lib/socketClient.js    Webbläsarens Socket.IO-anslutning
lib/sound.js           Ljud och musik med WebAudio, inga ljudfiler
app/page.js            Spelarens vy, med components/Player.js
app/host/page.js       Värdens vy, med components/Host.js
app/admin/page.js      Quizredigeraren
app/api/quizzes/       REST-API för quiz
app/api/ping/          Anropas av värdsidan var femte minut så att servern inte somnar
app/api/health/        Läser från databasen och svarar 503 om den inte går att nå
quizzes/*.json         33 medföljande quiz
tests/spel.test.mjs    Tester
```

**Rummen lever i serverns minne.** De speglas till Redis och läses in igen vid uppstart. Appen
kan därför bara köras som en enda instans, och den passar inte på Vercel eftersom den behöver
långlivade WebSocket-anslutningar.

**Ett spel går genom faserna** `lobby`, `countdown`, `preview` (3,5 sekunder), `question`,
`results` och till sist `winner`. Servern styr klockan, rättar svaren och räknar poängen.
Klienterna visar bara det servern skickar.

**Svarsalternativen blandas** varje gång en fråga visas. Den blandade frågan ligger i
`room.activeQ`. Använd alltid `currentQ(room)`, aldrig `room.quiz.questions[i]`, när ett svar
ska rättas.

### Socket-händelser

| Riktning | Händelser |
|---|---|
| Värd till server | `host:create`, `host:resume`, `host:quizzes`, `host:setQuiz`, `host:start`, `host:reveal`, `host:next`, `host:pause`, `host:unpause`, `host:skip`, `host:end`, `host:restart`, `host:reset` |
| Spelare till server | `player:join`, `player:rejoin`, `player:answer` |
| Server till alla i rummet | `room:quiz`, `room:reset`, `room:cleared`, `game:countdown`, `game:preview`, `game:question`, `game:paused`, `game:resumed`, `game:results`, `game:over`, `host:left` |
| Server till bara värden | `host:moved`, `host:available`, `room:players`, `game:answered` |
| Server till en spelare | `you:locked`, `you:result` |

Spelare får frågan utan bild och video, och `room:players` går bara till värden. Det är medvetet:
annars skickas alla avatarer och bilder till varje mobil.

### Återanslutning

Spelaren och värden har varsin token i `localStorage` (`mq_player` och `mq_host`). En spelare som
tappar anslutningen i lobbyn tas bort efter 60 sekunder. Under spelet ligger spelaren kvar.
Om värden försvinner stängs rummet efter tio minuter, så att värden hinner vara i `/admin`.

Bara den anslutning som är rummets värd (`hostRoom()`) får styra spelet. Öppnas `/host` i en flik till
tar den över, och den första får `host:moved`. Den tar tillbaka spelet när den andra stängs
(`host:available`).

Varje visad fråga har en `key`. Mobilen skickar om sitt svar med samma `key` tills servern bekräftat
det, så ett svar försvinner inte när nätet hackar och kan aldrig räknas på fel fråga.

Mobiler stänger ofta den gamla anslutningen *efter* att den nya har öppnats. Därför måste koden i
`disconnect` kontrollera att det är spelarens eller värdens aktuella anslutning som stängs. Ta inte bort den
kontrollen.

### Poäng

- Rätt svar ger 500 till 1 000 poäng beroende på hur snabbt det kom.
- En svit ger 100 extra poäng per tidigare rätt svar i rad, högst 500.
- Frågor med `double` ger dubbla poäng, bonusen inräknad.
- För `closest` (närmast vinner) får alla poäng efter hur nära de gissat. Bara den som är närmast
  räknas som rätt och behåller sin svit.

### Quiz

Frågetyperna är `single`, `truefalse`, `multi` och `closest`. Formatet för de tre första står i
`QUIZZES.md`. `closest` har `answer`, `min`, `max` och valfri `unit` i stället för `choices` och
`correct`. `quizzes/blandat.json` har exempel på alla fyra.

Egna quiz ligger i Redis i hashen `mq:quizzes`, ett fält per quiz. Ett eget quiz med samma `id`
som ett medföljande går före det. Ett nytt quiz får `id` från titeln. Är det upptaget får quizet nästa
lediga nummer, till exempel `film-2` med titeln "Film (2)". Pågående spel ligger i
`mq:room:<pin>` i sex timmar och listas i `mq:rooms`.

## Drift

**Deploy.** `render.yaml` och Render säger att varje ändring på `main` deployas automatiskt, men
de åtta senaste deployerna startades alla manuellt. Gå till Render, **Events**, efter varje merge.
Har ingen deploy startat väljer du **Manual Deploy** och **Deploy latest commit**.

**Ändrade miljövariabler.** Appen har två Redis-klienter: en i `server.js` och en i Next-bygget
som `/api/quizzes` använder. Äldre anteckningar säger att den andra låser värdet vid bygget. I ett
lokalt test med nuvarande kod läste båda det nya värdet efter en omstart. Kontrollera ändå att
loggen visar det nya värdet, och kör Manual Deploy om `/admin` och spelet beter sig olika.

**Är Redis igång?** Leta efter detta i Render, **Logs**, vid uppstart:

```
[store] redis config: scheme=rediss host=... user=default passLen=...
[store] redis connected ✓
> Mild Quiz on http://localhost:10000 [storage: redis]
```

`[storage: redis]` betyder bara att `REDIS_URL` är satt. Det är raden `redis connected ✓` som visar
att anslutningen fungerar. Den andra klienten loggar samma rader först när `/admin` öppnas.

Räkna också quizen i `/admin`. Fler än 33 betyder att egna quiz läses in. Exakt 33 betyder oftast
att Redis inte går att nå, eftersom Pontus har egna quiz. Titta i så fall i Upstash, **Data
Browser**, efter `mq:quizzes`. Finns den är quizen kvar, oavsett vad appen visar.

**Databasen raderas om den inte används.** Upstash tar bort gratisdatabaser efter en tids
inaktivitet (14 dagar enligt meddelandet i december 2026) men sparar en säkerhetskopia som går att
återställa till en ny databas. `.github/workflows/databas.yml` anropar därför `/api/health` två
gånger i veckan. Blir körningen röd under **Actions** når sajten inte databasen. GitHub stänger av
schemalagda körningar när repot varit orört i 60 dagar. Slå då på den igen under **Actions**.

**Gratisplanen somnar** efter ungefär en kvart utan trafik. Första sidladdningen tar då längre tid.
Öppna `/host` i god tid före ett spel.

## Kända problem

Ordnade efter hur mycket de kan störa.

1. **En paus överlever inte en omstart.** Den sparas inte i Redis, så frågan avslutas eller
   fortsätter när servern startar om.
2. **Närmast vinner ser motsägelsefullt ut.** Den som inte var närmast får skärmen för fel svar,
   men med poäng.
3. **Medföljande quiz går inte att radera i `/admin`** när Redis används. De ligger i `quizzes/`
   och kommer tillbaka direkt.
4. **Loggen visar för mycket.** `lib/store.js` skriver de två första och två sista tecknen i
   Redis-lösenordet vid uppstart. Ta bort `hint`.
5. **Många spelare blir tungt.** Hela spelarlistan med avatarer skickas till värden vid varje
   anslutning, och hela rummet skrivs till Redis vid varje svar. Över ungefär 50 spelare behövs
   avatarcachning och glesare skrivningar. Ta inte bort skrivningen helt, för den gör att ett spel
   kan återupptas efter en krasch.
6. **Beroenden behöver uppdateras.** `npm audit` visar kända sårbarheter, bland annat i `ws`
   under Socket.IO. Uppdatera i en egen pull request och testa ett helt spel efteråt.

Fler idéer finns i `IDEAS.md`.

## Tester

```bash
npm test
```

Testerna startar en lokal server med låtsas-Redis och spelar riktiga omgångar på ungefär 30
sekunder. De rör inte produktion. Stäng `npm run dev` först, eftersom båda använder `.next`.

Resultatet ska vara 18 godkända och 0 underkända.

Testerna täcker servern, inte utseendet. Prova ändringar i gränssnittet med ett värdfönster och
minst två spelare, varav en på en riktig mobil.

Efter en deploy: kontrollera loggen, räkna quizen i `/admin` och spela ett kort testspel.

## Bra första uppgifter

Börja med problem 4. Det är en liten ändring.

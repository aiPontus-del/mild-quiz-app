# Överlämning: Quizz & Shout

Det här är en fristående överlämning till den AI eller utvecklare som tar över Mild Quiz.
Läs hela filen innan du ändrar något. Uppgifterna är kontrollerade mot koden den 21 december 2026.

Projektägaren heter Pontus och skriver svenska. Gränssnittet är också på svenska.

## Vad det är

Quizz & Shout (tidigare Mild Quiz) är ett livequiz i Kahoot-stil med eget namn och utseende. Namnet och
färgerna står i `lib/brand.js`. Repot, tjänsten på Render och adressen heter fortfarande mild-quiz. Värden visar `/host` på en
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
| `ADMIN_PASSWORD` | Lösenord till `/admin` och `/api/quizzes` | `/admin` är låst i produktion och öppen lokalt |
| `PORT` | Sätts automatiskt av Render | 3000 |
| `MQ_PLAYER_GRACE_MS` | Hur länge en frånkopplad spelare är kvar i lobbyn, används av testerna | 60000 |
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
lib/video.js           Känner igen videolänkar som inte går att spela
lib/map.js             Kartans områden, projektion och avstånd (delas av server och webbläsare)
lib/teams.js           Spelsätten och lagens namn och färger (delas av server och webbläsare)
lib/brand.js           Spelets namn och färger, ändras här
lib/game.js            Svarsformernas färger (poängfunktionen här används inte)
lib/socketClient.js    Webbläsarens Socket.IO-anslutning
lib/sound.js           Ljud och musik med WebAudio, inga ljudfiler
app/page.js            Spelarens vy, med components/Player.js
app/host/page.js       Värdens vy, med components/Host.js
components/Studio.js   Studion bakom storbilden: väljer 3D eller bilder, se "Studion i 3D"
lib/studio3d.js        Ritar studion, figurerna och pallen i 3D (three.js)
lib/bokstaver.json     Bokstäverna i Bowlby One (SIL OFL) som konturer, till namnet i 3D
app/admin/page.js      Quizredigeraren
app/api/quizzes/       REST-API för quiz
app/api/ping/          Anropas av värdsidan var femte minut så att servern inte somnar
app/api/health/        Läser från databasen och svarar 503 om den inte går att nå
quizzes/*.json         43 medföljande quiz
public/assets/quiz/    Quizens fotografier, med fotografer i KÄLLOR.md
public/studio/         Studion som bilder, görs av scripts/studio-bilder.js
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
| Värd till server | `host:create`, `host:resume`, `host:quizzes`, `host:setQuiz`, `host:start`, `host:reveal`, `host:next`, `host:pause`, `host:unpause`, `host:skip`, `host:end`, `host:restart`, `host:reset`, `host:kick`, `host:setup`, `host:team` |
| Spelare till server | `room:info`, `player:team`, `player:join`, `player:rejoin`, `player:answer` |
| Server till alla i rummet | `room:setup`, `room:quiz`, `room:reset`, `room:cleared`, `game:countdown`, `game:preview`, `game:question`, `game:paused`, `game:resumed`, `game:over`, `host:left` |
| Server till bara värden | `host:moved`, `host:available`, `host:quizMissing`, `room:photos`, `game:results`, `room:players`, `game:answered`, `game:empty` |
| Server till en spelare | `you:locked`, `you:result`, `you:removed`, `you:team` |

Spelare får frågan utan bild och video, och `room:players` går bara till värden. Det är medvetet:
annars skickas alla avatarer och bilder till varje mobil. Selfies skickas en gång per spelare till
värden (`room:photos`) och ligger i Redis i `mq:photos:<pin>`, aldrig i själva rummet.

### Återanslutning

Spelaren och värden har varsin token i `localStorage` (`mq_player` och `mq_host`). En spelare som
tappar anslutningen i lobbyn visas som frånkopplad och tas bort efter 60 sekunder. Under spelet ligger
spelaren kvar. Vid "Spela igen" börjar de 60 sekunderna om för alla som är frånkopplade då.
Om värden försvinner stängs rummet efter tio minuter, så att värden hinner vara i `/admin`.

### Gå med mitt i spelet

Varje spelare har en första fråga, `from`. Den som går med under en pågående fråga är med från nästa och
börjar på 0 poäng. Under nedräkningen och förhandsvisningen hinner man med frågan som kommer. Till dess
finns spelaren bara i `room.players`, inte i topplistan eller bland dem som frågan väntar på. Använd därför
`playing(room)` när något räknas eller rättas. Den som är frånkopplad när värden trycker på start får
`from = AWAY` och kommer in på samma sätt när mobilen är tillbaka. Svaret på `player:join` och
`player:rejoin` har `waitsFor` (`question`, `game` eller `null`), som styr texten på mobilen.

En anslutning kan bara ha en spelare. Värden tar bort spelare genom att trycka på namnet i lobbyn eller
på 👥 under spelet.

### Lag

Värden väljer spelsätt i lobbyn. Det ligger i `room.mode` och går bara att ändra där.

- `solo`: alla mot alla.
- `teams`: lag med var sin mobil. Spelaren har `team` (platsen i `TEAMS`), och lagets poäng ligger i
  `room.teams`, inte hos spelarna. Efter varje fråga får laget snittet av medlemmarnas poäng, avrundat.
  Den som var ansluten när frågan började räknas, även utan svar. Den som var frånkopplad räknas bara om
  svaret kom in. Lag utan spelare är inte med. Den som inte valt lag vid start hamnar i det minsta laget.
  Den som kommer sent väljer själv, även ett lag utan spelare, och är inte med i spelet förrän det är gjort
  (`mustChoose`). Värden kan välja åt den under 👥. Ett lag som väntar på sin första fråga syns med 0 poäng.
- `shared`: lag med en mobil. Varje spelare är ett lag. Tiden gånger `room.timeFactor` (1 om värden inte väljer längre), och rätt svar ger
  1 000 poäng oavsett tid. Sviter och närhetspoäng fungerar som vanligt.

Byte till eller från `shared` tömmer lobbyn, eftersom ett lagnamn inte är ett personnamn. I båda lagspelen
delar lag med lika poäng plats.

### Studion i 3D
Storbilden har samma design på två sätt, och `useLook()` säger vilket:
- `3d`: `lib/studio3d.js` ritar studion på en yta bakom sidan. När musen rör sig flyttas blicken.
- `flat`: färdiga bilder av samma studio rakt framifrån, för datorer som inte klarar 3D.
- `null`: stående mobil som värd. Där finns ingen studio, bara bågen.

All text, alla knappar och alla siffror är vanlig HTML i båda fallen. 3D-delen mäter var
elementen med `data-3d` ligger och ritar bakom dem. Därför kan 3D stanna när som helst utan att
spelet märker det. Det byter till bilder när webbläsaren saknar 3D, när grafiken kraschar, vid fel i
koden och när det går under 24 bilder per sekund (först sänks skärpan och skuggorna stängs av).
Värden kan själv stänga av och slå på 3D under Spelsätt och i menyn ⋯. Valet sparas i webbläsaren
som `mq_3d`: `off` (värden valde) eller `slow` (datorn hann inte med).

`/host?3d=test` tvingar fram 3D på en dator utan grafikkort, för tester. Ändras studion, namnet eller
en färg på spelare eller lag ska bilderna göras om, se `scripts/studio-bilder.js`.

### Vem som är värd

Bara den anslutning som är rummets värd (`hostRoom()`) får styra spelet. Öppnas `/host` i en flik till
tar den över, och den första får `host:moved`. Den tar tillbaka spelet när den andra stängs
(`host:available`).

Varje visad fråga har en `key`. Mobilen skickar om sitt svar med samma `key` tills servern bekräftat
det, så ett svar försvinner inte när nätet hackar och kan aldrig räknas på fel fråga.

Mobiler stänger ofta den gamla anslutningen *efter* att den nya har öppnats. Därför måste koden i
`disconnect` kontrollera att det är spelarens eller värdens aktuella anslutning som stängs. Ta inte bort den
kontrollen.

### När ingen spelare är kvar

Har värden tagit bort alla, eller har alla varit frånkopplade i fem sekunder, pausas spelet
(`room.empty`) och storbilden visar koden. Kommer en spelare tillbaka fortsätter spelet av sig självt där
det var, med poängen kvar. Har det bara kommit nya spelare fortsätter värden med en knapp, och då från
nästa fråga. Hade värden redan pausat är det fortfarande pausat (`autoPaused` skiljer dem åt).

### Poäng

- Rätt svar ger 500 till 1 000 poäng beroende på hur snabbt det kom.
- En svit ger 100 extra poäng per tidigare rätt svar i rad, högst 500.
- Frågor med `double` ger dubbla poäng, bonusen inräknad.
- Suddig bild ger i stället 200 till 1 000, eftersom det blir lättare ju längre man väntar.
- Rätt ordning ger bara poäng om hela ordningen stämmer.
- För `closest` (närmast vinner) och `map` (pin på karta) får alla poäng efter hur nära de gissat. Bara den som är närmast
  räknas som rätt och behåller sin svit.

### Quiz

Frågetyperna är `single`, `truefalse`, `multi`, `closest`, `map`, `order` och `blur`. Formatet står i
`QUIZZES.md`, och `quizzes/blandat.json` har exempel på alla sju. En ny typ ska läggas till i
`server.js` (`shuffledQuestion`, `questionPublic`, `endQuestion`, `resultsSnapshot`, `player:answer`),
`lib/quizzes-fs.js`, `app/admin/page.js`, `components/Player.js`, `components/Host.js` och testerna.

Kartan är en egen fil, `public/assets/karta-1.json` (100 kB komprimerad, laddas ner en gång per mobil).
Den byggs av `scripts/bygg-karta.mjs` från Natural Earth, som är fri att använda. Ingen karttjänst
eller nyckel behövs. Byt nummer i filnamnet om kartan ändras.

När ett quiz öppnas i `/admin` följer en `version` med. Har någon annan sparat under tiden svarar API:t
409 och redigeraren frågar innan den skriver över. **Ladda ner säkerhetskopia** i `/admin` sparar alla
egna quiz i en fil. **Läs in säkerhetskopia** lägger bara till det som saknas och ändrar aldrig quiz som
finns.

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

Räkna också quizen i `/admin`. Fler än 43 betyder att egna quiz läses in. Exakt 43 betyder oftast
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

1. **Next.js 14 får inga fler säkerhetsrättningar.** `npm audit` visar kända sårbarheter. Byt
   huvudversion i en egen pull request och testa ett helt spel efteråt.

Fler idéer finns i `IDEAS.md`.

## Tester

```bash
npm test
```

Testerna startar en lokal server med låtsas-Redis och spelar riktiga omgångar på ungefär 30
sekunder. De rör inte produktion. Stäng `npm run dev` först, eftersom båda använder `.next`.

Resultatet ska vara 41 godkända och 0 underkända.

Testerna täcker servern, inte utseendet. Prova ändringar i gränssnittet med ett värdfönster och
minst två spelare, varav en på en riktig mobil.

Efter en deploy: kontrollera loggen, räkna quizen i `/admin` och spela ett kort testspel.

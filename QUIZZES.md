# Lägga till nya quiz / tävlingar

Varje quiz är **en JSON-fil** i mappen `quizzes/`. Servern läser in alla `.json`-filer
automatiskt vid start — du behöver inte registrera dem någonstans.

## Så lägger du till ett nytt quiz (2 steg)

1. **Kopiera** en befintlig fil (t.ex. `quizzes/rymden.json`) och döp om kopian.
2. **Redigera** titel och frågor, spara, och starta om servern (`npm run dev`).

## Grundformat

```json
{
  "id": "historia",
  "title": "Historia",
  "description": "Visas i listan på värdskärmen.",
  "questions": [
    { "text": "Vilket år föll Berlinmuren?", "choices": ["1987", "1989", "1991", "1993"], "correct": 1, "timeLimit": 20 }
  ]
}
```

- `id` unikt, små bokstäver, inga mellanslag.
- `correct` = **index** för rätt svar (`0` = första alternativet).
- `timeLimit` = sekunder per fråga.

## Frågetyper (`type`)

**Vanlig (standard)** — 4 alternativ, ett rätt. Sätt ingen `type` (eller `"single"`).

**Sant/Falskt** — `"type": "truefalse"`. Inga `choices` behövs (blir "Sant"/"Falskt"). `correct`: `0` = Sant, `1` = Falskt.
```json
{ "type": "truefalse", "text": "Solen är en stjärna.", "correct": 0, "timeLimit": 15 }
```

**Flera rätta** — `"type": "multi"`. `correct` är en **lista** med index. Spelaren markerar flera och trycker "Skicka". Full poäng bara om svaret matchar exakt.
```json
{ "type": "multi", "text": "Vilka är planeter?", "choices": ["Mars", "Månen", "Neptunus", "Pluto"], "correct": [0, 2], "timeLimit": 25 }
```

**Närmast vinner** — `"type": "closest"`. Spelarna drar ett reglage mellan `min` och `max` (heltal). Alla får poäng efter hur nära de är.
```json
{ "type": "closest", "text": "Vilket år släpptes den första iPhonen?", "answer": 2007, "min": 1990, "max": 2025, "unit": "år", "timeLimit": 20 }
```

**Pin på karta** — `"type": "map"`. Spelarna sätter en pin, och alla får poäng efter hur nära de är. `area` är `"world"`, `"europe"` eller `"sweden"`. `lat` och `lon` är koordinater från till exempel Google Maps. `place` visas med svaret och är valfri.
```json
{ "type": "map", "text": "Var ligger Machu Picchu?", "area": "world", "lat": -13.163, "lon": -72.545, "place": "Machu Picchu, Peru", "timeLimit": 40 }
```

**Rätt ordning** — `"type": "order"`. Skriv de fyra sakerna i **rätt ordning** i `choices`. Spelarna får dem blandade. `facts` (valfri) visas med svaret. Bara helt rätt ordning ger poäng.
```json
{ "type": "order", "text": "Ordna uppfinningarna, den äldsta först", "choices": ["Telefonen", "Televisionen", "Mobiltelefonen", "Webben"], "facts": ["1876", "1926", "1973", "1989"], "timeLimit": 40 }
```

**Suddig bild** — `"type": "blur"`. Som en vanlig fråga, men `image` krävs. Bilden är suddig från början och blir skarp när en tiondel av tiden är kvar.
```json
{ "type": "blur", "text": "Vad är det på bilden?", "image": "https://…/bild.jpg", "choices": ["En glödlampa", "En jordgubbe", "En luftballong", "En fallskärm"], "correct": 2, "timeLimit": 25 }
```

## Extra på vilken fråga som helst

- **Bild:** `"image": "https://…/bild.jpg"` — visas på storbilden. Egna bilder kan ligga i `public/assets/quiz/` (`"image": "/assets/quiz/bild.jpg"`). Repot är publikt, så använd bara bilder med fri licens och skriv in fotografen i `public/assets/quiz/KÄLLOR.md`.
- **Video:** `"video": "https://…/klipp.mp4"` — spelas upp på storbilden med ljud. Måste vara en direktlänk till en fil, inte YouTube eller Vimeo.
- **Dubbla poäng:** `"double": true` — frågan ger ×2 poäng (bonus inkluderad).

```json
{ "text": "Vad heter kaninen?", "double": true, "video": "https://…/klipp.mp4",
  "choices": ["Bugs", "Big Buck Bunny", "Roger", "Thumper"], "correct": 1, "timeLimit": 25 }
```

## Poäng

Rätt svar ger upp till 1000 poäng (snabbare = mer), och minst 500. På suddiga bilder är det minsta 200, så att det lönar sig att våga tidigt. Ovanpå det:
- **Streak-bonus:** +100 poäng per fråga i en svit av rätta svar (max +500).
- **Dubbla poäng:** hela summan (bas + bonus) ×2 på frågor med `"double": true`.

> Tips: `quizzes/blandat.json` innehåller ett exempel på varje funktion.

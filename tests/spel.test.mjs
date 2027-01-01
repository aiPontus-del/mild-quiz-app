// Spelar riktiga omgångar mot en lokal server via Socket.IO.
// Kör: npm test  (ca 40 sekunder, kräver inget nätverk och ingen Redis)
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { io } from 'socket.io-client';

const PORT = process.env.TEST_PORT || 3987;
const URL = `http://localhost:${PORT}`;
const PASSWORD = 'bara-for-test';
const ROOT = new globalThis.URL('..', import.meta.url).pathname;
const blandat = JSON.parse(readFileSync(`${ROOT}quizzes/blandat.json`, 'utf8'));

let server;
const sockets = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function connect() {
  const s = io(URL, { forceNew: true, transports: ['websocket'] });
  s.log = [];
  s.onAny((event, data) => s.log.push({ event, data }));
  sockets.push(s);
  return s;
}
const ask = (s, event, data) => s.timeout(10000).emitWithAck(event, data);

// Väntar på en händelse som uppfyller villkoret, även om den redan har kommit.
async function waitFor(s, event, match = () => true, ms = 12000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const hit = s.log.find((e) => e.event === event && match(e.data));
    if (hit) return hit.data;
    await sleep(20);
  }
  throw new Error(`Fick aldrig ${event}`);
}

async function lobby(names, quizId = 'blandat') {
  const host = connect();
  const room = await ask(host, 'host:create', { quizId });
  const players = [];
  for (const name of names) {
    const s = connect();
    const res = await ask(s, 'player:join', { pin: room.pin, name });
    assert.ok(res.ok, res.error);
    players.push(Object.assign(s, { token: res.token, playerId: res.playerId }));
  }
  return { host, players, pin: room.pin, token: room.token };
}

// Rätt eller fel svar för den fråga som visas. Alternativen blandas per fråga,
// så facit måste slås upp via alternativets text.
function answerFor(shown, right) {
  const q = blandat.questions.find((x) => x.text === shown.text);
  if (q.type === 'closest') return right ? q.answer : q.min;
  if (q.type === 'map') return right ? { lat: q.lat, lon: q.lon } : { lat: 59.33, lon: 18.06 };
  if (q.type === 'truefalse') return right ? q.correct : 1 - q.correct;
  if (q.type === 'order') { const order = q.choices.map((c) => shown.choices.indexOf(c)); return right ? order : order.reverse(); }
  const correct = [q.correct].flat().map((i) => shown.choices.indexOf(q.choices[i]));
  if (q.type === 'multi') return right ? correct : correct.slice(0, 1);
  return right ? correct[0] : shown.choices.findIndex((_, i) => i !== correct[0]);
}

before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'development', PORT, REDIS_URL: '', MQ_REDIS_MOCK: '1', ADMIN_PASSWORD: PASSWORD, MQ_PLAYER_GRACE_MS: '2500' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => { if (String(d).includes('> Mild Quiz on')) resolve(); });
    server.on('exit', (code) => reject(new Error(`Servern avslutades (${code})`)));
  });
});

after(() => {
  sockets.forEach((s) => s.disconnect());
  server.removeAllListeners('exit');
  server.kill();
});

describe('Mild Quiz', { concurrency: true }, () => {
  test('hel omgång med alla frågetyper ger rätt poäng och topplista', async () => {
    const { host, players } = await lobby(['Rätt', 'Fel', 'Tyst']);
    const [good, bad] = players;
    host.emit('host:start');

    for (let i = 0; i < blandat.questions.length; i++) {
      const shown = await waitFor(good, 'game:question', (q) => q.qIndex === i);
      assert.equal(shown.correct, undefined, 'facit får inte skickas till spelarna');
      assert.equal(shown.answer, undefined, 'facit får inte skickas till spelarna');
      for (const hidden of ['lat', 'lon', 'place', 'facts', 'image']) assert.equal(shown[hidden], undefined, `${hidden} får inte skickas till spelarna`);
      good.emit('player:answer', { answer: answerFor(shown, true) });
      bad.emit('player:answer', { answer: answerFor(shown, false) });
      await waitFor(host, 'game:answered', (a) => a.count === 2);
      host.log = host.log.filter((e) => e.event !== 'game:answered');
      host.emit('host:reveal');
      const results = await waitFor(host, 'game:results', (r) => r.qIndex === i);
      assert.equal(results.leaderboard.length, 3, 'alla spelare ska finnas i topplistan');
      host.emit('host:next');
    }

    const { podium } = await waitFor(host, 'game:over');
    assert.equal(podium[0].name, 'Rätt');
    assert.equal(podium[0].streak, blandat.questions.length);
    const mine = good.log.filter((e) => e.event === 'you:result').map((e) => e.data);
    assert.ok(mine.every((r) => r.correct));
    assert.equal(podium[0].score, mine.reduce((sum, r) => sum + r.points, 0));
    assert.equal(podium.find((p) => p.name === 'Tyst').score, 0);
  });

  test('pin, ordning och suddig bild rättas och finns kvar när värden laddar om', async () => {
    process.env.MQ_REDIS_MOCK = '1';
    const { host, players: [near, far, silent], pin, token } = await lobby(['Nära', 'Långt', 'Tyst']);
    const at = (type) => blandat.questions.findIndex((q) => q.type === type);
    const goTo = async (type) => {
      host.emit(host.log.some((e) => e.event === 'game:results' && e.data.qIndex === at(type) - 1) ? 'host:next' : 'host:skip');
      return waitFor(near, 'game:question', (q) => q.qIndex === at(type));
    };
    host.emit('host:start');
    for (let i = 0; i < at('map') - 1; i++) {
      await waitFor(host, 'game:countdown', () => true);
      host.emit('host:skip');
    }
    await goTo('map');
    for (const bad of [null, 5, {}, { lat: 'x', lon: 1 }, { lat: NaN, lon: 1 }]) assert.equal((await ask(near, 'player:answer', { answer: bad })).ok, false);
    assert.ok((await ask(near, 'player:answer', { answer: { lat: -12, lon: -77 } })).ok); // Lima
    assert.ok((await ask(far, 'player:answer', { answer: { lat: 999, lon: 18 } })).ok); // utanför kartan
    host.emit('host:reveal');
    const map = await waitFor(host, 'game:results', (r) => r.type === 'map');
    assert.deepEqual(map.guesses.map((g) => g.name), ['Nära', 'Långt']);
    assert.ok(map.guesses[0].dist > 450 && map.guesses[0].dist < 550, `${map.guesses[0].dist} km`);
    assert.equal(map.guesses[1].guess.lat, 80);
    assert.equal(map.place, 'Machu Picchu, Peru');
    const mine = await waitFor(near, 'you:result');
    assert.ok(mine.correct && mine.points > 850 && mine.points < 1000);
    assert.equal((await waitFor(far, 'you:result')).correct, false);
    assert.equal((await waitFor(silent, 'you:result')).points, 0);
    const reloaded = connect();
    assert.ok((await ask(reloaded, 'host:resume', { pin, token })).ok);
    const again = await waitFor(reloaded, 'game:results');
    assert.equal(again.question.text, 'Var ligger Machu Picchu?');
    assert.ok((await ask(host, 'host:resume', { pin, token })).ok);

    const order = await goTo('order');
    const right = answerFor(order, true);
    assert.notDeepEqual(right, [0, 1, 2, 3], 'får inte ligga rätt från början');
    for (const bad of [[0, 1, 2], [0, 0, 1, 2], [0, 1, 2, 4], 'abcd']) assert.equal((await ask(near, 'player:answer', { answer: bad })).ok, false);
    await ask(near, 'player:answer', { answer: right });
    await ask(far, 'player:answer', { answer: [right[0], right[1], right[3], right[2]] });
    host.emit('host:reveal');
    const sorted = await waitFor(host, 'game:results', (r) => r.type === 'order');
    assert.deepEqual(sorted.distribution, [2, 2, 1, 1]);
    assert.deepEqual(sorted.correct.map((i) => sorted.choices[i]), blandat.questions[at('order')].choices);
    assert.equal((await waitFor(far, 'you:result', (r) => r.type === undefined)).points, 0, 'bara helt rätt ordning ger poäng');

    const blur = await goTo('blur');
    assert.match((await waitFor(host, 'game:question', (q) => q.type === 'blur')).image, /suddig/);
    await ask(near, 'player:answer', { answer: answerFor(blur, true) });
    await sleep(3000);
    await ask(far, 'player:answer', { answer: answerFor(blur, true) });
    host.emit('host:reveal');
    const last = async (s) => { await sleep(200); return s.log.filter((e) => e.event === 'you:result').at(-1).data; };
    const [fast, slow] = [await last(near), await last(far)];
    assert.ok(fast.base - slow.base > 80, `${fast.base} mot ${slow.base}`); // 3 av 25 sekunder
  });

  test('spelare som återansluter innan den gamla anslutningen stängts är kvar', async () => {
    const { host, players: [player], pin } = await lobby(['Mobil', 'Annan']);
    host.emit('host:start');
    const shown = await waitFor(player, 'game:question');
    const again = connect();
    assert.ok((await ask(again, 'player:rejoin', { pin, token: player.token })).ok);
    player.disconnect();
    await sleep(300);
    again.emit('player:answer', { answer: answerFor(shown, true) });
    await waitFor(again, 'you:locked');
    host.emit('host:reveal');
    const { leaderboard } = await waitFor(host, 'game:results');
    const me = leaderboard.find((p) => p.name === 'Mobil');
    assert.equal(me.connected, true);
    assert.ok(me.score > 0);
  });

  test('paus stoppar svar och återupptas med tiden kvar', async () => {
    const { host, players: [player] } = await lobby(['Pausad']);
    host.emit('host:start');
    const shown = await waitFor(player, 'game:question');
    host.emit('host:pause');
    await waitFor(player, 'game:paused');
    player.emit('player:answer', { answer: answerFor(shown, true) });
    await sleep(300);
    assert.ok(!player.log.some((e) => e.event === 'you:locked'));
    host.emit('host:unpause');
    const { endsAt } = await waitFor(player, 'game:resumed');
    assert.ok(endsAt > shown.endsAt);
  });

  test('bara värden med rätt token får återuppta rummet', async () => {
    const { pin, token } = await lobby([]);
    assert.equal((await ask(connect(), 'host:resume', { pin, token: 'fel' })).ok, false);
    assert.equal((await ask(connect(), 'host:resume', { pin, token })).ok, true);
  });

  test('quiz-API:t kräver lösenord', async () => {
    assert.equal((await fetch(`${URL}/api/quizzes`)).status, 401);
    const res = await fetch(`${URL}/api/quizzes`, { headers: { 'x-admin-password': PASSWORD } });
    assert.equal(res.status, 200);
    assert.ok((await res.json()).quizzes.length >= 33);
  });

  test('databaskontrollen svarar utan lösenord och utan att visa något', async () => {
    const res = await fetch(`${URL}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  });

  test('databaskontrollen misslyckas när databasen saknas eller inte svarar', async () => {
    const code = `
      require('./lib/store.js').check().then(() => 'ok', () => 'fel').then((r) => { console.log('SVAR' + r); process.exit(0); });`;
    for (const REDIS_URL of ['', 'redis://127.0.0.1:1']) {
      const env = { ...process.env, MQ_REDIS_MOCK: '', REDIS_URL };
      const out = await new Promise((resolve, reject) => {
        execFile(process.execPath, ['-e', code], { cwd: ROOT, env, timeout: 30000 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
      });
      assert.equal(out.split('SVAR')[1].trim(), 'fel');
    }
  });

  test('egna quiz valideras, sparas och raderas', async () => {
    process.env.MQ_REDIS_MOCK = '1'; // utan detta skrivs quizet till quizzes/
    const QZ = createRequire(import.meta.url)('../lib/quizzes-fs.js');
    assert.ok((await QZ.save({ title: 'Tomt', questions: [] })).error);
    const { id } = await QZ.save({ title: 'Åäö-test', questions: [{ type: 'truefalse', text: 'Ja?', correct: 0 }] });
    assert.equal(id, 'aao-test');
    assert.equal(QZ.get(id).title, 'Åäö-test');
    await QZ.remove(id);
    assert.equal(QZ.rawOne(id), null);
  });

  test('nytt quiz med samma titel skriver inte över ett gammalt', async () => {
    process.env.MQ_REDIS_MOCK = '1';
    const QZ = createRequire(import.meta.url)('../lib/quizzes-fs.js');
    const quiz = (title, text, id) => ({ id, title, questions: [{ type: 'truefalse', text, correct: 0 }] });
    const first = await QZ.save(quiz('Dubblett', 'Ett?'));
    const second = await QZ.save(quiz('Dubblett', 'Två?'));
    assert.deepEqual([first.id, second.id], ['dubblett', 'dubblett-2']);
    assert.equal(QZ.get(first.id).questions[0].text, 'Ett?');
    assert.equal(QZ.get(second.id).questions[0].text, 'Två?');
    assert.equal(QZ.get(second.id).title, 'Dubblett (2)');

    // samma quiz en gång till (dubbelklick, nytt försök) ger ingen kopia
    assert.equal((await QZ.save(quiz('Dubblett', 'Två?'))).id, second.id);
    // redigering ändrar fortfarande det quiz som redigeras
    assert.equal((await QZ.save(quiz('Dubblett', 'Ändrad?', first.id))).id, first.id);
    assert.equal(QZ.get(first.id).questions[0].text, 'Ändrad?');
    // medföljande quiz skrivs inte heller över
    const film = QZ.get('film').questions.length;
    const own = await QZ.save(quiz('Film', 'Egen?'));
    assert.equal(own.id, 'film-2');
    assert.equal(QZ.get('film').questions.length, film);
    // även med en titel som är längre än ett id får vara
    const long = `${'a'.repeat(35)} lång titel`;
    const long1 = await QZ.save(quiz(long, 'Ett?'));
    const long2 = await QZ.save(quiz(long, 'Två?'));
    assert.equal(long2.id, QZ.slug(long2.id));
    assert.notEqual(long1.id, long2.id);
    for (const { id } of [first, second, own, long1, long2]) await QZ.remove(id);
    assert.equal(QZ.rawOne(long2.id), null);
  });

  test('quiz som inte når databasen rapporteras som fel, inte som sparat', async () => {
    const code = `
      const QZ = require('./lib/quizzes-fs.js');
      (async () => {
        const saved = await QZ.save({ title: 'Borta', questions: [{ type: 'truefalse', text: 'Ja?', correct: 0 }] });
        const removed = await QZ.remove('borta');
        console.log('SVAR' + JSON.stringify({ saved, removed }));
        process.exit(0);
      })();`;
    const env = { ...process.env, MQ_REDIS_MOCK: '', REDIS_URL: 'redis://127.0.0.1:1' };
    const out = await new Promise((resolve, reject) => {
      execFile(process.execPath, ['-e', code], { cwd: ROOT, env, timeout: 30000 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
    });
    const { saved, removed } = JSON.parse(out.split('SVAR')[1]);
    assert.match(saved.error, /kunde inte sparas/);
    assert.equal(saved.ok, undefined);
    assert.match(removed.error, /kunde inte raderas/);
  });

  test('egna quiz finns kvar i spelet när databasen tappas', async () => {
    const code = `
      const store = require('./lib/store.js');
      const QZ = require('./lib/quizzes-fs.js');
      (async () => {
        await QZ.save({ title: 'Eget', questions: [{ type: 'truefalse', text: 'Ja?', correct: 0 }] });
        store.loadQuizzes = async () => { throw new Error('nere'); };
        await QZ.refresh();
        console.log('SVAR' + QZ.get('eget').title);
        process.exit(0);
      })();`;
    const out = await new Promise((resolve, reject) => {
      execFile(process.execPath, ['-e', code], { cwd: ROOT, env: { ...process.env, MQ_REDIS_MOCK: '1' }, timeout: 30000 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
    });
    assert.equal(out.split('SVAR')[1].trim(), 'Eget');
  });

  test('värd som återansluter innan den gamla anslutningen stängts behåller rummet', async () => {
    const { host, players: [player], pin, token } = await lobby(['Gäst', 'Gäst 2']);
    const again = connect();
    assert.ok((await ask(again, 'host:resume', { pin, token })).ok);
    host.disconnect();
    await sleep(300);
    again.emit('host:start');
    const shown = await waitFor(player, 'game:question');
    player.emit('player:answer', { answer: answerFor(shown, true) });
    await waitFor(again, 'game:answered', (a) => a.count === 1, 2000);
  });

  test('paus fungerar även under nedräkning och förhandsvisning', async () => {
    const { host, players: [player] } = await lobby(['Otålig']);
    host.emit('host:start');
    await waitFor(player, 'game:preview');
    host.emit('host:pause');
    await waitFor(player, 'game:paused', undefined, 1000);
    await sleep(4000); // längre än förhandsvisningen
    assert.ok(!player.log.some((e) => e.event === 'game:question'), 'frågan får inte starta under paus');
    host.emit('host:unpause');
    await waitFor(player, 'game:question', undefined, 4000);
  });

  test('paus i nedräkningen syns för den som återansluter och går att häva', async () => {
    const { host, players: [player], pin, token } = await lobby(['Tidig']);
    host.emit('host:start');
    await waitFor(player, 'game:countdown');
    host.emit('host:pause');
    await waitFor(player, 'game:paused', undefined, 1000);
    const hostAgain = connect();
    const playerAgain = connect();
    assert.ok((await ask(hostAgain, 'host:resume', { pin, token })).ok);
    assert.ok((await ask(playerAgain, 'player:rejoin', { pin, token: player.token })).ok);
    await waitFor(hostAgain, 'game:countdown', undefined, 1000);
    await waitFor(hostAgain, 'game:paused', undefined, 1000);
    await waitFor(playerAgain, 'game:paused', undefined, 1000);
    await sleep(3000);
    assert.ok(!playerAgain.log.some((e) => e.event === 'game:preview'), 'nedräkningen ska stå still');
    hostAgain.emit('host:unpause');
    await waitFor(playerAgain, 'game:question', undefined, 8000);
  });

  test('spelare som inte gått med igen efter "Nytt spel" får inga frågor', async () => {
    const { host, players: [old], pin } = await lobby(['Gammal']);
    host.emit('host:reset');
    await waitFor(old, 'room:cleared');
    assert.ok((await ask(connect(), 'player:join', { pin, name: 'Ny' })).ok);
    host.emit('host:start');
    await sleep(1000);
    assert.ok(!old.log.some((e) => e.event === 'game:countdown'));
  });

  test('den som kommer sent är med från nästa fråga och börjar på 0 poäng', async () => {
    const { host, players: [first], pin } = await lobby(['Först']);
    host.emit('host:start');
    const one = await waitFor(first, 'game:question');
    const late = connect();
    const joined = await ask(late, 'player:join', { pin, name: 'Sen' });
    assert.equal(joined.waitsFor, 'question');
    assert.equal((await ask(late, 'player:answer', { key: one.key, answer: answerFor(one, true) })).ok, false, 'får inte svara på en fråga som redan pågår');
    await sleep(200);
    assert.ok(!late.log.some((e) => e.event === 'game:question'));
    // en låst mobil ändrar inte vad den sena väntar på
    late.disconnect();
    const again = connect();
    assert.equal((await ask(again, 'player:rejoin', { pin, token: joined.token })).waitsFor, 'question');
    // den som väntar räknas inte, så frågan tar slut när den första har svarat
    await ask(first, 'player:answer', { key: one.key, answer: answerFor(one, true) });
    const results = await waitFor(host, 'game:results', undefined, 1500);
    assert.deepEqual(results.leaderboard.map((p) => p.name), ['Först']);
    await sleep(200);
    assert.ok(!again.log.some((e) => ['game:question', 'you:result'].includes(e.event)));

    host.emit('host:next');
    const two = await waitFor(again, 'game:question', (q) => q.qIndex === 1);
    await ask(again, 'player:answer', { key: two.key, answer: answerFor(two, true) });
    await ask(first, 'player:answer', { key: two.key, answer: answerFor(two, false) });
    const { leaderboard } = await waitFor(host, 'game:results', (r) => r.qIndex === 1);
    const mine = await waitFor(again, 'you:result');
    assert.equal(leaderboard.find((p) => p.name === 'Sen').score, mine.points);

    host.emit('host:next');
    await waitFor(first, 'game:preview', (q) => q.qIndex === 2);
    const justInTime = connect();
    assert.equal((await ask(justInTime, 'player:join', { pin, name: 'Precis' })).waitsFor, null);
    await waitFor(justInTime, 'game:question', (q) => q.qIndex === 2);

    host.emit('host:end');
    await waitFor(host, 'game:over');
    const after = connect();
    assert.equal((await ask(after, 'player:join', { pin, name: 'Nästa omgång' })).waitsFor, 'game');
    await waitFor(host, 'room:players', (d) => d.players.length === 4);
    host.log = [];
    host.emit('host:restart');
    const { players } = await waitFor(host, 'room:players');
    assert.deepEqual(players.map((p) => [p.score, p.waiting]), Array(4).fill([0, false]));
  });

  test('"Spela igen" tar bara med dem som är kvar', async () => {
    const { host, players: [stays, locked, gone], pin } = await lobby(['Kvar', 'Låst', 'Hemma']);
    host.emit('host:start');
    await waitFor(host, 'game:question');
    locked.disconnect(); gone.disconnect();
    await sleep(200);
    host.emit('host:end');
    await waitFor(host, 'game:over');
    host.log = [];
    host.emit('host:restart');
    const { players } = await waitFor(host, 'room:players');
    assert.deepEqual(players.map((p) => p.connected), [true, false, false], 'syns som frånkopplade en stund');
    assert.ok((await ask(connect(), 'player:rejoin', { pin, token: locked.token })).ok);
    await waitFor(host, 'room:players', (d) => d.players.map((p) => p.name).join() === 'Kvar,Låst', 5000);
    const back = connect();
    assert.equal((await ask(back, 'player:rejoin', { pin, token: gone.token })).joinAgain, true);
    assert.ok((await ask(back, 'player:join', { pin, name: 'Hemma' })).ok, 'kan gå med igen med samma namn');
    assert.ok(stays.connected);
  });

  test('den som är borta när spelet startar är inte med förrän den kommer tillbaka', async () => {
    const { host, players: [here, away], pin } = await lobby(['Här', 'Borta']);
    away.disconnect();
    await waitFor(host, 'room:players', (d) => d.players.some((p) => !p.connected));
    host.emit('host:start');
    await waitFor(here, 'game:question');
    await sleep(2700); // tas inte bort medan spelet pågår
    host.emit('host:reveal');
    assert.deepEqual((await waitFor(host, 'game:results')).leaderboard.map((p) => p.name), ['Här']);
    const back = connect();
    assert.equal((await ask(back, 'player:rejoin', { pin, token: away.token })).waitsFor, 'question');
    host.emit('host:next');
    await waitFor(back, 'game:question', (q) => q.qIndex === 1);
  });

  test('värden kan ta bort en spelare', async () => {
    const { host, players: [good, bad], pin } = await lobby(['Snäll', 'Busig']);
    good.emit('host:kick', { id: bad.playerId });
    await sleep(200);
    assert.ok(!bad.log.some((e) => e.event === 'you:removed'), 'en spelare kan inte ta bort någon');
    host.emit('host:start');
    const shown = await waitFor(good, 'game:question');
    await ask(good, 'player:answer', { key: shown.key, answer: answerFor(shown, true) });
    host.emit('host:kick', { id: bad.playerId });
    await waitFor(bad, 'you:removed');
    const { leaderboard } = await waitFor(host, 'game:results', undefined, 1500); // väntar inte på den borttagna
    assert.deepEqual(leaderboard.map((p) => p.name), ['Snäll']);
    host.emit('host:next');
    await waitFor(good, 'game:question', (q) => q.qIndex === 1);
    assert.ok(!bad.log.some((e) => e.data?.qIndex === 1));
    assert.equal((await ask(bad, 'player:rejoin', { pin, token: bad.token })).joinAgain, true);
  });

  test('spelet väntar när alla spelare är borttagna', async () => {
    const { host, players: [one, two], pin, token } = await lobby(['Ett', 'Två']);
    host.emit('host:start');
    await waitFor(one, 'game:question');
    host.emit('host:kick', { id: one.playerId });
    await waitFor(one, 'you:removed');
    assert.ok(!host.log.some((e) => e.event === 'game:empty' && e.data.empty), 'en är kvar');
    host.emit('host:kick', { id: two.playerId });
    await waitFor(host, 'game:empty', (d) => d.empty, 1000);
    await waitFor(host, 'game:paused', undefined, 1000);
    host.emit('host:unpause'); // ingen att fortsätta med
    await sleep(200);
    assert.ok(!host.log.some((e) => e.event === 'game:resumed'));
    const again = connect();
    await ask(again, 'host:resume', { pin, token });
    await waitFor(again, 'game:empty', (d) => d.empty, 1000);

    const late = connect();
    assert.equal((await ask(late, 'player:join', { pin, name: 'Ny' })).waitsFor, 'question');
    await sleep(200);
    assert.ok(!late.log.some((e) => e.event === 'game:countdown'), 'värden bestämmer när det fortsätter');
    again.emit('host:unpause');
    await waitFor(late, 'game:question', (q) => q.qIndex === 1);
    await waitFor(again, 'game:empty', (d) => !d.empty, 1000);

    // i resultatet, och när spelet avslutas i stället
    again.emit('host:reveal');
    await waitFor(again, 'game:results');
    again.log = [];
    again.emit('host:kick', { id: (await ask(late, 'player:join', { pin, name: 'Ny' })).playerId });
    await waitFor(again, 'game:empty', (d) => d.empty, 1000);
    again.emit('host:end');
    assert.deepEqual((await waitFor(again, 'game:over')).podium, []);
    await waitFor(again, 'game:empty', (d) => !d.empty, 1000);
  });

  test('tappar alla kontakten pausas spelet och fortsätter med poängen kvar', async () => {
    const { host, players: [one], pin } = await lobby(['Ensam']);
    host.emit('host:start');
    const first = await waitFor(one, 'game:question');
    await ask(one, 'player:answer', { key: first.key, answer: answerFor(first, true) });
    const { score } = await waitFor(one, 'you:result');
    host.emit('host:next');
    const shown = await waitFor(one, 'game:question', (q) => q.qIndex === 1);
    one.disconnect();
    await sleep(1000);
    assert.ok(!host.log.some((e) => e.event === 'game:paused'), 'ett kort avbrott märks inte');
    await waitFor(host, 'game:empty', (d) => d.empty, 6000);
    await sleep(1000);
    const back = connect();
    assert.ok((await ask(back, 'player:rejoin', { pin, token: one.token })).ok);
    const { endsAt } = await waitFor(back, 'game:resumed', undefined, 1000);
    assert.ok(endsAt > shown.endsAt + 800, 'tiden har stått still');
    await waitFor(host, 'game:empty', (d) => !d.empty, 1000);
    await ask(back, 'player:answer', { key: shown.key, answer: answerFor(shown, true) });
    assert.ok((await waitFor(back, 'you:result')).score > score);
  });

  test('har värden pausat fortsätter spelet inte av sig självt', async () => {
    const { host, players: [one], pin } = await lobby(['Ensam']);
    host.emit('host:start');
    await waitFor(one, 'game:question');
    host.emit('host:pause');
    await waitFor(one, 'game:paused');
    one.disconnect();
    await waitFor(host, 'game:empty', (d) => d.empty, 7000);
    const back = connect();
    await ask(back, 'player:rejoin', { pin, token: one.token });
    await waitFor(host, 'game:empty', (d) => !d.empty, 1000);
    await sleep(300);
    assert.ok(!back.log.some((e) => e.event === 'game:resumed'));
    host.emit('host:unpause');
    await waitFor(back, 'game:resumed', undefined, 1000);
  });

  test('en anslutning ger en spelare', async () => {
    const { host, players: [player], pin } = await lobby(['En']);
    const same = await ask(player, 'player:join', { pin, name: 'En' });
    assert.equal(same.playerId, player.playerId, 'dubbeltryck ger samma spelare');
    assert.ok((await ask(player, 'player:join', { pin, name: 'Två' })).error);
    assert.ok((await ask(host, 'player:join', { pin, name: 'Värd' })).error);
    for (let i = 0; i < 40; i++) assert.ok((await ask(connect(), 'player:join', { pin, name: `Kollega ${i}` })).ok, 'många från samma kontor får vara med');
    await waitFor(host, 'room:players', (d) => d.players.length === 41);
  });

  test('spelare kan inte styra spelet', async () => {
    const { host, players: [player], pin } = await lobby(['Nyfiken', 'Annan']);
    for (const event of ['host:setQuiz', 'host:start', 'host:reset']) player.emit(event, { quizId: 'antiken' });
    await sleep(500);
    assert.ok(!host.log.some((e) => ['game:countdown', 'room:cleared', 'room:quiz'].includes(e.event)));
    host.emit('host:start');
    await waitFor(host, 'game:question');
    for (const event of ['host:pause', 'host:reveal', 'host:skip', 'host:end', 'host:restart']) player.emit(event);
    await sleep(500);
    assert.ok(!host.log.some((e) => ['game:paused', 'game:results', 'game:over', 'room:reset'].includes(e.event)));
    assert.ok((await ask(connect(), 'player:rejoin', { pin, token: player.token })).ok, 'spelaren är kvar');
  });

  test('svar som skickas om efter återanslutning räknas en gång och bara på rätt fråga', async () => {
    const { host, players: [player], pin } = await lobby(['Hackig', 'Annan']);
    host.emit('host:start');
    const shown = await waitFor(player, 'game:question');
    player.disconnect();
    const again = connect();
    await ask(again, 'player:rejoin', { pin, token: player.token });
    const same = await waitFor(again, 'game:question');
    assert.equal(same.key, shown.key);
    const answer = { key: shown.key, answer: answerFor(shown, true) };
    assert.equal((await ask(again, 'player:answer', answer)).ok, true);
    assert.equal((await ask(again, 'player:answer', answer)).ok, true, 'samma svar igen bekräftas');
    host.emit('host:skip');
    const next = await waitFor(again, 'game:question', (q) => q.qIndex === 1);
    assert.equal((await ask(again, 'player:answer', answer)).ok, false, 'gammalt svar räknas inte på ny fråga');
    assert.equal((await ask(again, 'player:answer', { key: next.key, answer: answerFor(next, true) })).ok, true);
  });

  test('en andra värdflik tar över och den första tar tillbaka spelet', async () => {
    const { host, pin, token } = await lobby(['Gäst']);
    const second = connect();
    assert.ok((await ask(second, 'host:resume', { pin, token })).ok);
    await waitFor(host, 'host:moved', undefined, 1000);
    assert.equal((await ask(host, 'host:resume', { pin, token, standby: true })).standby, true, 'en väntande flik tar inte spelet');
    second.disconnect();
    await waitFor(host, 'host:available', undefined, 2000);
    const back = await ask(host, 'host:resume', { pin, token, standby: true });
    assert.equal(back.standby, undefined);
    assert.ok((await ask(connect(), 'player:join', { pin, name: 'Ny' })).ok);
    await waitFor(host, 'room:players', (d) => d.players.some((p) => p.name === 'Ny'), 2000);
  });

  test('lösenordsgissning spärras för den som gissar, inte för andra', async () => {
    const login = (password, ip) => fetch(`${URL}/api/quizzes`, { headers: { 'x-admin-password': password, 'cf-connecting-ip': ip } });
    for (let i = 0; i < 10; i++) assert.equal((await login('fel' + i, '192.0.2.1')).status, 401);
    const blocked = await login(PASSWORD, '192.0.2.1');
    assert.equal(blocked.status, 429);
    assert.match((await blocked.json()).error, /Vänta 15 minuter/);
    assert.equal((await login(PASSWORD, '192.0.2.2')).status, 200);
  });

  test('ett raderat quiz stoppar starten i stället för att bytas ut', async () => {
    const { host, pin } = await lobby(['Gäst']);
    host.emit('host:setQuiz', { quizId: 'finns-inte' });
    const { quizzes } = await waitFor(host, 'host:quizMissing', undefined, 3000);
    assert.ok(quizzes.length >= 33);
    assert.ok(!host.log.some((e) => e.event === 'room:quiz'));
    assert.ok((await ask(connect(), 'player:join', { pin, name: 'Kvar i lobbyn' })).ok);
  });

  test('selfies skickas en gång till värden och aldrig till andra spelare', async () => {
    const { host, players: [other], pin, token } = await lobby(['Annan']);
    const photo = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
    const s = connect();
    const { playerId } = await ask(s, 'player:join', { pin, name: 'Selfie', avatar: photo });
    assert.equal((await waitFor(host, 'room:photos'))[playerId], photo);
    host.emit('host:start');
    await waitFor(host, 'game:question');
    host.emit('host:reveal');
    await waitFor(host, 'game:results');
    host.emit('host:end');
    await waitFor(other, 'game:over');
    assert.equal(JSON.stringify(host.log).split(photo).length - 1, 1);
    assert.ok(!JSON.stringify(other.log).includes(photo));
    const again = connect();
    assert.ok((await ask(again, 'host:resume', { pin, token })).ok);
    assert.equal((await waitFor(again, 'room:photos'))[playerId], photo, 'en omladdad värdsida får bilderna igen');
  });

  test('paus, selfies och det senaste läget finns kvar i databasen', async () => {
    const code = `
      const store = require('./lib/store.js');
      const p = { id: 'a', name: 'A', avatar: 'data:image/jpeg;base64,AAAA', score: 0, team: 0, here: 'k' };
      const room = { pin: '123456', quiz: { id: 'x' }, mode: 'teams', timeFactor: 3, teams: [{ score: 5, points: 5 }], phase: 'question', players: new Map([['a', p]]), answers: new Map(), paused: true, pausedRemaining: 7000 };
      (async () => {
        store.savePhoto(room.pin, 'a', p.avatar);
        for (let i = 1; i <= 20; i++) { p.score = i; store.save(room); }
        await store.save(room);
        const [saved] = await store.loadAll();
        store.save(room);
        await store.remove(room.pin);
        console.log('SVAR' + JSON.stringify({ saved, left: (await store.loadAll()).length }));
        process.exit(0);
      })();`;
    const out = await new Promise((resolve, reject) => {
      execFile(process.execPath, ['-e', code], { cwd: ROOT, env: { ...process.env, MQ_REDIS_MOCK: '1' }, timeout: 30000 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
    });
    const { saved, left } = JSON.parse(out.split('SVAR')[1]);
    assert.equal(saved.paused, true);
    assert.equal(saved.pausedRemaining, 7000);
    assert.deepEqual([saved.mode, saved.timeFactor, saved.teams, saved.players[0].team, saved.players[0].here], ['teams', 3, [{ score: 5, points: 5 }], 0, 'k']);
    assert.equal(saved.players[0].score, 20);
    assert.equal(saved.players[0].avatar, 'data:image/jpeg;base64,AAAA');
    assert.equal(left, 0, 'ett borttaget rum kommer inte tillbaka');
  });

  test('den som sparar sist får en varning om någon annan har ändrat quizet', async () => {
    process.env.MQ_REDIS_MOCK = '1';
    const QZ = createRequire(import.meta.url)('../lib/quizzes-fs.js');
    const { id } = await QZ.save({ title: 'Delat', questions: [{ type: 'truefalse', text: 'Ja?', correct: 0 }] });
    const quiz = QZ.rawOne(id);
    const version = QZ.version(quiz);
    assert.ok((await QZ.save({ ...quiz, version, description: 'Anna' })).ok);
    assert.equal((await QZ.save({ ...quiz, version, description: 'Bo' })).conflict, true);
    assert.equal(QZ.rawOne(id).description, 'Anna');
    assert.ok((await QZ.save({ ...quiz, description: 'Bo' })).ok, 'går att skriva över med flit');
    assert.equal(QZ.rawOne(id).description, 'Bo');
  });

  test('säkerhetskopian lägger tillbaka det som saknas och ändrar inget annat', async () => {
    process.env.MQ_REDIS_MOCK = '1';
    const QZ = createRequire(import.meta.url)('../lib/quizzes-fs.js');
    const quiz = (id, text) => ({ id, title: id, questions: [{ type: 'truefalse', text, correct: 0 }] });
    await QZ.save(quiz('kvar', 'Nyare?'));
    const missing = await QZ.save({ ...quiz('borta', 'Från kopian?'), restore: true });
    const kept = await QZ.save({ ...quiz('kvar', 'Äldre?'), restore: true });
    assert.deepEqual([missing.skipped, kept.skipped], [undefined, true]);
    assert.equal(QZ.get('borta').questions[0].text, 'Från kopian?');
    assert.equal(QZ.get('kvar').questions[0].text, 'Nyare?');
    // ett medföljande quiz som ändrats får tillbaka ändringen, och går att återställa
    assert.deepEqual(QZ.origin('antiken'), { custom: false, bundled: true });
    assert.match((await QZ.remove('antiken')).error, /Medföljande/);
    await QZ.save({ ...quiz('antiken', 'Min version?'), restore: true });
    assert.deepEqual(QZ.origin('antiken'), { custom: true, bundled: true });
    assert.ok((await QZ.remove('antiken')).ok);
    assert.notEqual(QZ.get('antiken').questions[0].text, 'Min version?');
  });

  test('alla medföljande quiz är giltiga och deras bilder finns', () => {
    const { validate } = createRequire(import.meta.url)('../lib/quizzes-fs.js');
    const files = readdirSync(`${ROOT}quizzes`).filter((f) => f.endsWith('.json'));
    const ids = files.map((f) => {
      const quiz = JSON.parse(readFileSync(`${ROOT}quizzes/${f}`, 'utf8'));
      assert.equal(validate(quiz), null, f);
      for (const { image } of quiz.questions) if (image?.startsWith('/')) assert.ok(existsSync(`${ROOT}public${image}`), `${f}: ${image} saknas`);
      return quiz.id;
    });
    assert.equal(new Set(ids).size, files.length, 'två quiz har samma id');
  });

  test('orimliga värden stoppas när quizet sparas', async () => {
    const { validate, normQuestion } = createRequire(import.meta.url)('../lib/quizzes-fs.js');
    const check = (q) => validate({ title: 'T', questions: [{ text: 'F', ...q }] });
    const single = { choices: ['1', '2', '3', '4'], correct: 0 };
    assert.equal(check(single), null);
    for (const timeLimit of [-5, 0, 4, 301, 9e9, 'hej', '']) assert.match(check({ ...single, timeLimit }), /tiden/);
    assert.ok(check({ ...single, correct: 1.5 }));
    assert.ok(check({ ...single, type: 'okänd' }));
    const closest = { type: 'closest', answer: 5, min: 0, max: 10 };
    assert.equal(check(closest), null);
    assert.match(check({ ...closest, answer: 3.14 }), /heltal/);
    assert.match(check({ ...closest, answer: null }), /rätt svar/);
    const map = { type: 'map', area: 'europe', lat: 48.9, lon: 2.3 };
    assert.equal(check(map), null);
    assert.match(check({ ...map, lat: '' }), /markera rätt plats/);
    assert.match(check({ ...map, lat: -13 }), /utanför kartan/);
    assert.match(check({ ...map, area: 'toString' }), /välj karta/);
    const order = { type: 'order', choices: ['A', 'B', 'C', 'D'] };
    assert.equal(check(order), null);
    assert.match(check({ ...order, choices: ['A', 'B', 'C', 'a '] }), /likadant/);
    assert.match(check({ ...single, type: 'blur' }), /suddig/);
    assert.equal(check({ ...single, type: 'blur', image: '/x.jpg' }), null);
    assert.equal(normQuestion({ ...single, timeLimit: -5 }).timeLimit, 5, 'gamla quiz med orimlig tid går att spela');
  });

  // ---- lag ----
  const setUp = async (host, setup) => { await sleep(100); host.log = []; host.emit('host:setup', setup); return waitFor(host, 'room:setup'); };
  const last = (s, event) => s.log.filter((e) => e.event === event).at(-1)?.data;

  test('lag med var sin mobil: laget får snittet, och bara de som är med räknas', async () => {
    const { host, players: [a, b, c, d], pin } = await lobby(['A', 'B', 'C', 'D']);
    assert.deepEqual((await setUp(host, { mode: 'teams', teams: 3 })).sizes, [0, 0, 0]);
    for (const [s, team] of [[a, 0], [b, 0], [c, 1]]) assert.ok((await ask(s, 'player:team', { team })).ok);
    for (const team of [3, -1, '0', 'length', null]) assert.equal((await ask(a, 'player:team', { team })).ok, false);
    a.emit('host:team', { id: c.playerId, team: 0 }); // en spelare kan inte flytta andra
    await ask(d, 'player:team', { team: 'random' });
    assert.equal(last(d, 'you:team').team, 2, 'slumpen väljer det minsta laget');
    host.emit('host:team', { id: d.playerId, team: 1 });
    await waitFor(d, 'you:team', (x) => x.team === 1);

    // ett svar saknas: 0 poäng för den spelaren
    host.emit('host:start');
    const round = async (i, answers) => {
      const shown = await waitFor(a, 'game:question', (q) => q.qIndex === i);
      for (const [s, right] of answers) assert.ok((await ask(s, 'player:answer', { key: shown.key, answer: answerFor(shown, right) })).ok);
      return shown;
    };
    const results = async (i) => { host.emit('host:reveal'); const r = await waitFor(host, 'game:results', (x) => x.qIndex === i); await sleep(100); return r; };
    await round(0, [[a, true], [c, true], [d, true]]);
    const one = await results(0);
    const pts = (s) => last(s, 'you:result').points;
    const team = (r, id) => r.teams.find((t) => t.id === id);
    assert.deepEqual(one.teams.map((t) => t.id), [1, 0], 'ett tomt lag är inte med');
    assert.equal(team(one, 0).points, Math.round(pts(a) / 2));
    assert.equal(team(one, 1).points, Math.round((pts(c) + pts(d)) / 2));
    assert.deepEqual([last(b, 'you:result').team.id, last(b, 'you:result').team.rank], [0, 2]);

    // B:s mobil dör under frågan: kostar den frågan men inte nästa
    host.emit('host:next');
    await round(1, [[a, true]]);
    b.disconnect();
    await sleep(100);
    assert.equal(team(await results(1), 0).points, Math.round(pts(a) / 2));
    host.emit('host:next');
    // en sen spelare väljer lag själv och räknas från nästa fråga
    await waitFor(a, 'game:question', (q) => q.qIndex === 2);
    const late = connect();
    const res = await ask(late, 'player:join', { pin, name: 'Sen' });
    assert.deepEqual([res.team, res.waitsFor, res.lobby], [null, 'question', false]);
    assert.equal((await ask(late, 'player:team', { team: 7 })).ok, false);
    assert.ok((await ask(late, 'player:team', { team: 0 })).ok);
    assert.equal((await ask(late, 'player:team', { team: 1 })).ok, false, 'lag byts bara före start');
    await round(2, [[a, true]]);
    const three = await results(2);
    assert.equal(team(three, 0).points, pts(a));
    // en borttagen spelare tar inte med sig lagets poäng
    const before = team(three, 1).score;
    host.emit('host:kick', { id: c.playerId });
    host.emit('host:kick', { id: d.playerId });
    await waitFor(d, 'you:removed');
    host.emit('host:end');
    const over = await waitFor(host, 'game:over');
    assert.equal(over.podium.find((t) => t.id === 1).score, before);
    assert.deepEqual(over.best.map((p) => p.name), ['A']);
    assert.deepEqual(over.places.map((p) => p.rank), [1, 2]);

    // Spela igen: lagen är kvar men börjar om på 0
    host.log = [];
    host.emit('host:restart');
    const { players } = await waitFor(host, 'room:players');
    assert.deepEqual(players.map((p) => [p.name, p.team, p.score]), [['A', 0, 0], ['B', 0, 0], ['Sen', 0, 0]]);
    assert.ok((await ask(late, 'player:team', { team: 1 })).ok);
    host.emit('host:start');
    await waitFor(late, 'game:question', (q) => q.qIndex === 0);
    host.emit('host:reveal');
    const fresh = await waitFor(host, 'game:results', (r) => r.qIndex === 0);
    assert.deepEqual(fresh.teams.map((t) => [t.score, t.rank]), [[0, 1], [0, 1]], 'lika poäng ger samma plats');
  });

  test('lag som försvinner eller inte har valts fylls på jämnt', async () => {
    const { host, players, pin } = await lobby(['A', 'B', 'C', 'D', 'E', 'F']);
    await setUp(host, { mode: 'teams', teams: 6 });
    for (const [i, s] of players.slice(0, 4).entries()) await ask(s, 'player:team', { team: i + 2 });
    assert.deepEqual((await setUp(host, { teams: 2 })).sizes, [2, 2]);
    for (const bad of [{ teams: 1 }, { teams: 7 }, { teams: 2.5 }, { mode: 'x' }, { timeFactor: 9 }]) {
      const { mode, sizes, timeFactor } = await setUp(host, bad);
      assert.deepEqual([mode, sizes.length, timeFactor], ['teams', 2, 1]);
    }
    const again = connect();
    players[0].disconnect();
    assert.notEqual((await ask(again, 'player:rejoin', { pin, token: players[0].token })).team, null, 'laget finns kvar efter återanslutning');
    players[1].emit('host:setup', { mode: 'solo' });
    host.log = [];
    host.emit('host:start');
    await waitFor(host, 'game:question');
    const list = last(host, 'room:players').players;
    assert.deepEqual([0, 1].map((t) => list.filter((p) => p.team === t).length), [3, 3]);
    host.log = [];
    host.emit('host:setup', { mode: 'solo' });
    await sleep(200);
    assert.ok(!host.log.some((e) => e.event === 'room:setup'), 'spelsättet ändras bara i lobbyn');
  });

  test('den som kommer sent till ett lagspel väljer lag, även ett som är tomt', async () => {
    const { host, players: [first], pin } = await lobby(['Först']);
    await setUp(host, { mode: 'teams', teams: 4 });
    await ask(first, 'player:team', { team: 0 });
    host.emit('host:start');
    await waitFor(first, 'game:question');
    const [late, slow, lucky] = [connect(), connect(), connect()];
    const joined = await ask(late, 'player:join', { pin, name: 'Sen' });
    assert.equal(joined.team, null);
    const slowToken = (await ask(slow, 'player:join', { pin, name: 'Velar' })).token;
    await ask(lucky, 'player:join', { pin, name: 'Slump' });
    assert.ok((await ask(late, 'player:team', { team: 2 })).ok);
    assert.deepEqual([last(late, 'you:in').team, last(late, 'you:in').waitsFor], [2, 'question']);
    host.emit('host:reveal');
    const teamsIn = async (i) => (await waitFor(host, 'game:results', (r) => r.qIndex === i)).teams.map((t) => t.id).sort();
    assert.deepEqual(await teamsIn(0), [0, 2], 'det nya laget syns direkt');
    // val medan resultatet visas ändrar listan på storbilden
    host.log = [];
    assert.ok((await ask(lucky, 'player:team', { team: 'random' })).ok);
    assert.ok([0, 2].includes(last(lucky, 'you:team').team), 'slumpen väljer bland lagen som spelar');

    // den som inte har valt är inte med, och hindrar ingen annan
    host.log = [];
    host.emit('host:next');
    const two = await waitFor(late, 'game:question', (q) => q.qIndex === 1);
    assert.equal((await ask(slow, 'player:answer', { key: two.key, answer: answerFor(two, true) })).ok, false);
    for (const s of [first, late, lucky]) await ask(s, 'player:answer', { key: two.key, answer: answerFor(two, true) });
    const r = await waitFor(host, 'game:results', (x) => x.qIndex === 1, 1500);
    assert.deepEqual(r.teams.map((t) => t.id).sort(), [0, 2]);
    assert.ok(r.teams.every((t) => t.score > 0));
    assert.ok(!r.leaderboard.some((p) => p.name === 'Velar'));

    // låst mobil: får fortfarande välja. Värden kan också välja åt den.
    slow.disconnect();
    const back = connect();
    const again = await ask(back, 'player:rejoin', { pin, token: slowToken });
    assert.equal(again.team, null);
    host.emit('host:next');
    await waitFor(first, 'game:preview', (q) => q.qIndex === 2);
    host.emit('host:team', { id: again.playerId, team: 3 });
    assert.equal((await waitFor(back, 'you:in')).waitsFor, null, 'hinner med frågan som just ska börja');
    const three = await waitFor(back, 'game:question', (q) => q.qIndex === 2);
    assert.ok((await ask(back, 'player:answer', { key: three.key, answer: answerFor(three, true) })).ok);
    host.emit('host:reveal');
    assert.deepEqual(await teamsIn(2), [0, 2, 3]);
  });

  test('ensam kvar utan lag: spelet väntar, och fortsätter när laget är valt', async () => {
    const { host, players: [first], pin } = await lobby(['Först']);
    await setUp(host, { mode: 'teams', teams: 2 });
    await ask(first, 'player:team', { team: 0 });
    host.emit('host:start');
    await waitFor(first, 'game:question');
    const late = connect();
    await ask(late, 'player:join', { pin, name: 'Sen' });
    host.emit('host:kick', { id: first.playerId });
    await waitFor(host, 'game:empty', (d) => d.empty, 7000);
    host.log = [];
    host.emit('host:unpause');
    await sleep(200);
    assert.ok(!host.log.some((e) => e.event === 'game:countdown'), 'ingen har valt lag än');
    await ask(late, 'player:team', { team: 1 });
    host.emit('host:unpause');
    await waitFor(late, 'game:question', (q) => q.qIndex === 1);
    host.emit('host:reveal');
    assert.deepEqual((await waitFor(host, 'game:results', (r) => r.qIndex === 1)).teams.map((t) => t.id), [1]);
  });

  test('borta eller omladdad: laget finns kvar, och den som inte har valt får välja', async () => {
    const { host, players: [here, chosen, undecided], pin } = await lobby(['Här', 'Vald', 'Ovald']);
    await setUp(host, { mode: 'teams', teams: 3 });
    await ask(here, 'player:team', { team: 0 });
    await ask(chosen, 'player:team', { team: 1 });
    // mobilen laddas om medan värden har bytt till alla mot alla: den ska ändå veta sitt lag
    await setUp(host, { mode: 'solo' });
    chosen.disconnect();
    const reloaded = connect();
    assert.equal((await ask(reloaded, 'player:rejoin', { pin, token: chosen.token })).team, 1);
    await setUp(host, { mode: 'teams' });

    reloaded.disconnect(); undecided.disconnect();
    await waitFor(host, 'room:players', (d) => d.players.filter((p) => !p.connected).length === 2);
    host.emit('host:start');
    await waitFor(here, 'game:question');
    const [one, two] = [connect(), connect()];
    assert.equal((await ask(one, 'player:rejoin', { pin, token: chosen.token })).team, 1);
    assert.equal((await ask(two, 'player:rejoin', { pin, token: undecided.token })).team, null);
    assert.ok((await ask(two, 'player:team', { team: 2 })).ok);
    host.emit('host:reveal');
    assert.deepEqual((await waitFor(host, 'game:results')).teams.map((t) => t.id).sort(), [0, 1, 2]);
  });

  test('lag med en mobil: vanlig tid om värden inte väljer mer, inga poäng för snabbhet och delad seger', async () => {
    const { host, players: [person], pin } = await lobby(['Anna']);
    assert.equal((await ask(connect(), 'room:info', { pin })).mode, 'solo');
    assert.equal((await setUp(host, { mode: 'shared' })).timeFactor, 1, 'vanlig tid från början');
    await setUp(host, { timeFactor: 2 });
    assert.equal((await waitFor(person, 'room:cleared')).why, 'shared');
    assert.equal((await ask(connect(), 'room:info', { pin })).mode, 'shared');
    const [fast, slow] = [connect(), connect()];
    for (const [s, name] of [[fast, 'Snabb'], [slow, 'Sen']]) assert.ok((await ask(s, 'player:join', { pin, name })).ok);
    host.emit('host:start');
    for (let i = 0; i < blandat.questions.length; i++) {
      const shown = await waitFor(fast, 'game:question', (q) => q.qIndex === i);
      assert.equal(shown.timeLimit, 2 * (blandat.questions[i].timeLimit || 20));
      await ask(fast, 'player:answer', { key: shown.key, answer: answerFor(shown, true) });
      await sleep(700);
      await ask(slow, 'player:answer', { key: shown.key, answer: answerFor(shown, true) });
      await waitFor(host, 'game:results', (r) => r.qIndex === i);
      await sleep(50);
      assert.equal(last(slow, 'you:result').points, last(fast, 'you:result').points, shown.type);
      assert.equal(last(slow, 'you:result').base, 1000, shown.type);
      host.emit('host:next');
    }
    const over = await waitFor(host, 'game:over');
    assert.deepEqual(over.podium.map((t) => t.rank), [1, 1]);
    assert.deepEqual(over.best, []);
  });
});

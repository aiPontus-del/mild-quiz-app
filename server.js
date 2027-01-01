// Custom Node server: Next.js + Socket.IO + in-memory game rooms.
// Optional durability via Redis (set REDIS_URL) so games survive a restart.
const { createServer } = require('http');
const { parse } = require('url');
const fs = require('fs');
const path = require('path');
const next = require('next');
const { Server } = require('socket.io');
const store = require('./lib/store');

const dev = process.env.NODE_ENV !== 'production';
const port = process.env.PORT || 3000;
const app = next({ dev });
const handle = app.getRequestHandler();

const PREVIEW_MS = 3500;
const HOST_GRACE_MS = 600000;   // keep a room alive this long if the host drops or is busy in /admin
const PLAYER_GRACE_MS = Number(process.env.MQ_PLAYER_GRACE_MS) || 60000;  // keep a lobby player this long if they drop
const EMPTY_MS = 5000;           // everybody offline for this long pauses the game

const QZ = require('./lib/quizzes-fs');
const MAP = require('./lib/map');
const { MODES, MIN_TEAMS, TIME_FACTORS, TEAMS, ranked } = require('./lib/teams');
const getQuiz = (id) => QZ.get(id);
const quizMeta = () => QZ.meta();

const PALETTE = ['#C93F23', '#2A6FC0', '#8F5D00', '#8A3B6B', '#7A2413'];
const newId = () => Math.random().toString(36).slice(2, 9);
const newToken = () => newId() + newId();
function makePin(rooms) { let pin; do { pin = String(Math.floor(100000 + Math.random() * 900000)); } while (rooms.has(pin)); return pin; }
function colorFor(name) { return PALETTE[(name.charCodeAt(0) + name.length) % PALETTE.length]; }
function cleanAvatar(a) {
  if (typeof a !== 'string') return null;
  a = a.trim();
  if (!a) return null;
  if (a.startsWith('data:image/jpeg;base64,') || a.startsWith('data:image/png;base64,')) return a.length <= 32000 ? a : null;
  if (!a.startsWith('data:') && a.length <= 8) return a;
  return null;
}
// A blurred image gets easier to see all the time, so waiting has to cost more.
function basePoints(t, lim, type) { const f = Math.min(1, Math.max(0, t / lim)); return Math.round(1000 * (1 - f * (type === 'blur' ? 0.8 : 0.5))); }
// Types without right or wrong: everybody gets points by how close they are.
const isNearest = (q) => q.type === 'closest' || q.type === 'map';
const missBy = (answer, q) => (q.type === 'map' ? MAP.kmBetween(answer, q.answer) : Math.abs(answer - q.answer));
function nearPoints(d, q) {
  const zero = q.type === 'map' ? MAP.areaOf(q.area).zero : Math.max(1, q.max - q.min);
  return Math.round(1000 * Math.pow(1 - Math.min(1, d / zero), 2));
}
function isCorrect(answer, q) {
  if (q.type === 'order') return q.correct.every((c, i) => answer[i] === c);
  if (q.type === 'multi') {
    const want = Array.isArray(q.correct) ? q.correct : [q.correct];
    const got = Array.isArray(answer) ? answer : [answer];
    if (got.length !== want.length) return false;
    return [...want].sort().join(',') === [...got].sort().join(',');
  }
  return answer === q.correct;
}
const isPhoto = (avatar) => !!avatar && avatar.startsWith('data:');
// Lists never carry photos, only emojis. The host gets each photo once
// (sendPhotos) and looks it up by player id; players don't show the others' photos.
const smallAvatar = (p) => (isPhoto(p.avatar) ? null : p.avatar || null);
// Every player has a first question, p.from. Somebody who joins in the middle of a
// game waits for the next one, and is not in any list or count until then.
const AWAY = 1e9; // no first question yet: offline when the game started, or has not chosen a team
// Joined during a team game and has not chosen a team: is not in the game until then
const mustChoose = (room, p) => room.mode === 'teams' && room.phase !== 'lobby' && p.team == null;
const isPlaying = (room, p) => room.phase === 'lobby' || (p.from || 0) <= room.qIndex;
const playing = (room) => [...room.players.values()].filter((p) => isPlaying(room, p));
const firstQuestion = (room) => (['lobby', 'countdown', 'preview'].includes(room.phase) ? room.qIndex : room.qIndex + 1);
// What a waiting player is waiting for: the next question or the next game
function waitsFor(room, p) {
  if (isPlaying(room, p)) return null;
  return room.phase === 'winner' || room.qIndex + 1 >= room.quiz.questions.length ? 'game' : 'question';
}
function publicPlayers(room, list = [...room.players.values()]) {
  return list.map((p) => ({ id: p.id, name: p.name, initial: p.initial, color: p.color, avatar: smallAvatar(p), score: p.score, streak: p.streak, connected: p.connected !== false, waiting: !isPlaying(room, p), team: room.mode === 'teams' ? p.team : undefined }));
}
function leaderboard(room, list = playing(room)) { return publicPlayers(room, list).sort((a, b) => b.score - a.score); }

// ---- teams (mode 'teams'): a player's team is p.team, null until it is chosen ----
const noTeams = (n) => Array.from({ length: n }, () => ({ score: 0, points: 0 }));
const teamSizes = (room) => room.teams.map((_, i) => [...room.players.values()].filter((p) => p.team === i && p.connected).length);
const hasTeam = (room, i) => Number.isInteger(i) && !!room.teams[i];
// Is in the next question. Their team is already on the screen, with 0 points, so that
// everybody can see that it is in the game.
const isComing = (room, p) => p.connected && waitsFor(room, p) === 'question';
// A team without players is not in the game. One that has lost them keeps its points.
const isActive = (room, i) => room.teams[i].score > 0 || [...room.players.values()].some((p) => p.team === i && (isPlaying(room, p) || isComing(room, p)));
function smallestTeam(room) {
  const sizes = teamSizes(room);
  let ids = room.teams.map((_, i) => i);
  // during a game: one of the teams that play, unless there is only one
  const active = ids.filter((i) => isActive(room, i));
  if (room.phase !== 'lobby' && active.length >= MIN_TEAMS) ids = active;
  const least = Math.min(...ids.map((i) => sizes[i]));
  ids = ids.filter((i) => sizes[i] === least);
  return ids[Math.floor(Math.random() * ids.length)];
}
function teamStandings(room) {
  const list = room.teams.map((t, id) => ({ id, name: TEAMS[id].name, score: t.score, points: t.points })).filter((t) => isActive(room, t.id));
  return ranked(list).sort((a, b) => a.rank - b.rank);
}
// The team gets the average of its members. Counted are those who were online when the
// question started, and everybody who answered: a phone that dies costs the team the
// question it was lost in, but not the rest of the evening.
function scoreTeams(room) {
  const key = currentQ(room).key;
  room.teams.forEach((t, i) => {
    const members = playing(room).filter((p) => p.team === i && (p.here === key || room.answers.has(p.id)));
    t.points = members.length ? Math.round(members.reduce((sum, p) => sum + p.last.points, 0) / members.length) : 0;
    t.score += t.points;
  });
}
const currentQ = (room) => room.activeQ || room.quiz.questions[room.qIndex];
const setupOf = (room) => ({ mode: room.mode, timeFactor: room.timeFactor, sizes: room.mode === 'teams' ? teamSizes(room) : null });

function answeredStats(room) {
  let count = 0, total = 0;
  for (const p of playing(room)) {
    if (p.connected !== false) { total++; if (room.answers && room.answers.has(p.id)) count++; }
  }
  return { count, total };
}

app.prepare().then(async () => {
  const rooms = new Map();
  const httpServer = createServer((req, res) => handle(req, res, parse(req.url, true)));
  const io = new Server(httpServer);

  const persist = (room) => { store.save(room); };
  // Players never listen to room:players — broadcasting it to the whole room
  // re-sends every avatar to every phone on every join (O(N^2) traffic).
  const sendPhotos = (room) => {
    const host = io.sockets.sockets.get(room.hostSocketId);
    if (!host) return;
    if (!host.data.photos) host.data.photos = new Set();
    const photos = {};
    for (const p of room.players.values()) {
      if (isPhoto(p.avatar) && !host.data.photos.has(p.id)) { photos[p.id] = p.avatar; host.data.photos.add(p.id); }
    }
    if (Object.keys(photos).length) host.emit('room:photos', photos);
  };
  const sendPlayers = (room, list) => {
    sendPhotos(room);
    if (room.hostSocketId) io.to(room.hostSocketId).emit('room:players', { players: list || publicPlayers(room) });
  };
  const sendSetup = (room) => { io.to(room.pin).emit('room:setup', setupOf(room)); };
  function setTeam(room, p, team) {
    if (p.team === team) return;
    p.team = team;
    if (p.socketId) io.to(p.socketId).emit('you:team', { team });
  }
  // A team for somebody who joined during the game: now they get a first question
  function enterTeam(room, p, team) {
    setTeam(room, p, team);
    const socket = p.connected && io.sockets.sockets.get(p.socketId);
    if (!socket) return; // gets it when the phone is back
    p.from = firstQuestion(room);
    socket.emit('you:in', joined(room, p));
    emitCurrentToPlayer(socket, room, p);
  }
  // Players never render the question image/video — only the host screen does.
  const sendQuestion = (room, ev, full) => {
    const slim = Object.assign({}, full); delete slim.image; delete slim.video;
    if (room.hostSocketId) io.to(room.hostSocketId).emit(ev, full);
    io.to(room.pin).except(room.hostSocketId || '__nohost__').emit(ev, slim);
  };
  const drop = (pin) => { store.remove(pin); };

  function clearRoomTimer(room) {
    if (room.timer) { clearTimeout(room.timer); room.timer = null; }
    if (room.countdownT) { clearInterval(room.countdownT); room.countdownT = null; }
    if (room.previewT) { clearTimeout(room.previewT); room.previewT = null; }
  }
  function questionPublic(q, qIndex, total, extra) {
    return Object.assign({ key: q.key, qIndex, total, text: q.text, type: q.type, choices: q.choices, image: q.image, video: q.video, double: q.double, timeLimit: q.timeLimit, min: q.min, max: q.max, unit: q.unit, area: q.area }, extra || {});
  }
  function shuffleArr(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function shuffledQuestion(q) {
    if (q.type === 'closest') return { type: q.type, text: q.text, image: q.image, video: q.video, double: q.double, timeLimit: q.timeLimit, answer: q.answer, min: q.min, max: q.max, unit: q.unit || null };
    if (q.type === 'map') return { type: q.type, text: q.text, image: q.image, video: q.video, double: q.double, timeLimit: q.timeLimit, area: q.area, answer: { lat: q.lat, lon: q.lon }, place: q.place };
    if (q.type === 'truefalse') return { type: q.type, text: q.text, image: q.image, video: q.video, double: q.double, timeLimit: q.timeLimit, choices: q.choices, correct: q.correct };
    let order;
    // things to put in order must not be in order from the start
    do order = shuffleArr([...Array(q.choices.length).keys()]); while (q.type === 'order' && order.every((orig, idx) => orig === idx));
    const choices = order.map((i) => q.choices[i]);
    let correct;
    if (q.type === 'multi') { const set = new Set(Array.isArray(q.correct) ? q.correct : [q.correct]); correct = order.map((orig, idx) => (set.has(orig) ? idx : -1)).filter((x) => x >= 0); }
    else if (q.type === 'order') correct = q.choices.map((_, i) => order.indexOf(i)); // first to last
    else { correct = order.indexOf(q.correct); }
    return { type: q.type, text: q.text, image: q.image, video: q.video, double: q.double, timeLimit: q.timeLimit, choices, correct, facts: q.facts };
  }
  const standings = (room) => (room.mode === 'teams' ? { teams: teamStandings(room) } : {});
  function resultsSnapshot(room) {
    const q = currentQ(room);
    // one phone per team: a team that waits for the next question is shown too
    const lb = leaderboard(room, room.mode === 'shared' ? [...room.players.values()].filter((p) => isPlaying(room, p) || isComing(room, p)) : undefined);
    if (isNearest(q)) {
      const guesses = [];
      for (const p of room.players.values()) {
        const a = room.answers.get(p.id);
        if (a != null) guesses.push({ id: p.id, name: p.name, initial: p.initial, color: p.color, avatar: smallAvatar(p), guess: a.answer, dist: missBy(a.answer, q), points: p.last ? p.last.points : 0, team: room.mode === 'teams' ? p.team : undefined });
      }
      guesses.sort((x, y) => x.dist - y.dist);
      return { qIndex: room.qIndex, type: q.type, answer: q.answer, unit: q.unit || null, area: q.area, place: q.place, guesses, leaderboard: lb, ...standings(room), isLast: room.qIndex + 1 >= room.quiz.questions.length, double: q.double };
    }
    const dist = q.choices.map(() => 0);
    for (const [id, a] of room.answers.entries()) {
      const sel = Array.isArray(a.answer) ? a.answer : [a.answer];
      // order: how many put each thing in its right place
      if (q.type === 'order') sel.forEach((i, at) => { if (i === q.correct[at]) dist[at] += 1; });
      else sel.forEach((i) => { if (dist[i] != null) dist[i] += 1; });
    }
    return { qIndex: room.qIndex, correct: q.correct, type: q.type, choices: q.choices, facts: q.facts, distribution: dist, leaderboard: lb, ...standings(room), isLast: room.qIndex + 1 >= room.quiz.questions.length, double: q.double };
  }

  function startCountdown(room, nextIdx) {
    clearRoomTimer(room);
    room.phase = 'countdown'; room.qIndex = nextIdx; room.paused = false;
    room.countN = 3;
    io.to(room.pin).emit('game:countdown', { n: room.countN });
    persist(room);
    runCountdown(room);
    setEmpty(room, false); checkEmpty(room);
  }
  function runCountdown(room) {
    room.countdownT = setInterval(() => {
      room.countN -= 1;
      if (room.countN <= 0) startPreview(room);
      else io.to(room.pin).emit('game:countdown', { n: room.countN });
    }, 800);
  }
  function startPreview(room) {
    clearRoomTimer(room);
    // the key lets a player resend an answer after a reconnect without it ever
    // being counted for another question
    room.activeQ = Object.assign(shuffledQuestion(room.quiz.questions[room.qIndex]), { key: newId() });
    if (room.mode === 'shared') room.activeQ.timeLimit *= room.timeFactor;
    room.phase = 'preview'; room.paused = false;
    room.previewEndsAt = Date.now() + PREVIEW_MS;
    sendQuestion(room, 'game:preview', questionPublic(room.activeQ, room.qIndex, room.quiz.questions.length));
    persist(room);
    room.previewT = setTimeout(() => startQuestion(room), PREVIEW_MS);
  }
  function startQuestion(room) {
    clearRoomTimer(room);
    const q = currentQ(room);
    room.phase = 'question'; room.answers = new Map(); room.startedAt = Date.now(); room.paused = false;
    room.endsAt = room.startedAt + q.timeLimit * 1000;
    for (const p of playing(room)) if (p.connected) p.here = q.key;
    sendQuestion(room, 'game:question', questionPublic(q, room.qIndex, room.quiz.questions.length, { endsAt: room.endsAt }));
    if (room.hostSocketId) io.to(room.hostSocketId).emit('game:answered', answeredStats(room));
    persist(room);
    room.timer = setTimeout(() => endQuestion(room), q.timeLimit * 1000);
  }
  function endQuestion(room) {
    clearRoomTimer(room);
    if (room.phase !== 'question') return;
    room.phase = 'results';
    const q = currentQ(room);
    const limitMs = q.timeLimit * 1000;
    if (isNearest(q)) {
      let best = Infinity;
      for (const a of room.answers.values()) { const d = missBy(a.answer, q); if (d < best) best = d; }
      for (const p of playing(room)) {
        const a = room.answers.get(p.id);
        if (a != null) {
          const d = missBy(a.answer, q);
          const isClosest = d === best;
          const base = nearPoints(d, q);
          let bonus = 0;
          if (isClosest) { bonus = Math.min(p.streak, 5) * 100; }
          let pts = base + bonus; if (q.double) pts *= 2;
          p.score += pts;
          p.streak = isClosest ? p.streak + 1 : 0;
          p.last = { correct: isClosest, points: pts, base, bonus, streak: p.streak, double: q.double, guess: a.answer, answer: q.answer, dist: d, unit: q.unit || null, type: q.type, place: q.place };
        } else {
          p.streak = 0;
          p.last = { correct: false, points: 0, base: 0, bonus: 0, streak: 0, double: q.double, guess: null, answer: q.answer, dist: null, unit: q.unit || null, type: q.type, place: q.place };
        }
      }
      finishQuestion(room);
      return;
    }
    for (const p of playing(room)) {
      const a = room.answers.get(p.id);
      if (a && isCorrect(a.answer, q)) {
        // one phone per team: no points for speed, or the team that talks the least wins
        const base = room.mode === 'shared' ? 1000 : basePoints(a.timeMs, limitMs, q.type);
        const bonus = Math.min(p.streak, 5) * 100;
        let pts = base + bonus; if (q.double) pts *= 2;
        p.score += pts; p.streak += 1;
        p.last = { correct: true, points: pts, base, bonus, streak: p.streak, double: q.double };
      } else {
        p.streak = 0;
        p.last = { correct: false, points: 0, base: 0, bonus: 0, streak: 0, double: q.double };
      }
    }
    finishQuestion(room);
  }
  function finishQuestion(room) {
    if (room.mode === 'teams') scoreTeams(room);
    const snap = resultsSnapshot(room);
    if (room.hostSocketId) io.to(room.hostSocketId).emit('game:results', snap); // players get you:result
    for (const p of playing(room)) if (p.socketId) io.to(p.socketId).emit('you:result', resultFor(room, p, snap.leaderboard));
    persist(room);
  }
  function resultFor(room, p, lb = leaderboard(room)) {
    const rank = 1 + lb.filter((x) => x.score > p.score).length;
    const team = room.mode === 'teams' ? teamStandings(room).find((t) => t.id === p.team) : undefined;
    return Object.assign({ score: p.score, rank, team }, p.last || { correct: false, points: 0 });
  }
  function gameOver(room) {
    const lb = leaderboard(room);
    if (room.mode === 'solo') return { podium: lb.slice(0, 3) };
    const list = room.mode === 'teams' ? teamStandings(room) : ranked(lb);
    const top = lb.length ? lb[0].score : 0;
    return {
      podium: list.slice(0, 3),
      more: list.slice(3).filter((x) => x.rank <= 3), // share a place with somebody on the podium
      places: list.map(({ id, rank }) => ({ id, rank })),
      best: room.mode === 'teams' && top > 0 ? lb.filter((p) => p.score === top) : [],
    };
  }
  function endGame(room) {
    setEmpty(room, false);
    clearRoomTimer(room);
    room.phase = 'winner';
    io.to(room.pin).emit('game:over', gameOver(room));
    persist(room);
  }

  function pause(room) {
    if (!['countdown', 'preview', 'question'].includes(room.phase) || room.paused) return false;
    room.paused = true;
    if (room.phase === 'preview') room.pausedRemaining = Math.max(0, room.previewEndsAt - Date.now());
    else if (room.phase === 'question') {
      room.pausedRemaining = Math.max(0, room.endsAt - Date.now());
      room.pausedElapsed = Math.max(0, Date.now() - room.startedAt);
    }
    clearRoomTimer(room);
    io.to(room.pin).emit('game:paused');
    persist(room);
    return true;
  }
  function unpause(room) {
    if (!['countdown', 'preview', 'question'].includes(room.phase) || !room.paused) return;
    room.paused = false; room.autoPaused = false;
    if (room.phase !== 'question') {
      io.to(room.pin).emit('game:resumed', {});
      if (room.phase === 'countdown') runCountdown(room);
      else {
        room.previewEndsAt = Date.now() + room.pausedRemaining;
        room.previewT = setTimeout(() => startQuestion(room), room.pausedRemaining);
      }
      persist(room);
      return;
    }
    room.startedAt = Date.now() - (room.pausedElapsed || 0);
    room.endsAt = Date.now() + (room.pausedRemaining || 0);
    room.timer = setTimeout(() => endQuestion(room), room.pausedRemaining || 0);
    io.to(room.pin).emit('game:resumed', { endsAt: room.endsAt });
    persist(room);
  }
  function goOn(room) {
    if (room.qIndex + 1 >= room.quiz.questions.length) endGame(room); else startCountdown(room, room.qIndex + 1);
  }

  // ---- a game without players waits (room.empty) instead of playing on by itself ----
  // autoPaused: the game paused itself, so it also goes on by itself when a player is
  // back. If the host had paused it, it stays paused.
  const online = (room) => [...room.players.values()].filter((p) => p.connected && !mustChoose(room, p));
  function setEmpty(room, empty) {
    clearTimeout(room.emptyT); room.emptyT = null;
    if (!empty) room.autoPaused = false;
    if (!!room.empty === empty) return;
    room.empty = empty;
    if (room.hostSocketId) io.to(room.hostSocketId).emit('game:empty', { empty });
  }
  function checkEmpty(room) {
    if (['lobby', 'winner'].includes(room.phase) || room.empty || online(room).length) return;
    clearTimeout(room.emptyT);
    const stop = () => {
      if (['lobby', 'winner'].includes(room.phase) || online(room).length || rooms.get(room.pin) !== room) return;
      if (pause(room)) { room.autoPaused = true; persist(room); }
      setEmpty(room, true);
    };
    // everybody removed: at once. Everybody offline: perhaps just a short break in the wifi.
    if (room.players.size === 0) stop(); else room.emptyT = setTimeout(stop, EMPTY_MS);
  }
  function playerIsBack(room, player) {
    if (!isPlaying(room, player)) return; // can't answer this question: the host goes on when enough have joined
    const resume = room.autoPaused;
    setEmpty(room, false);
    if (resume) unpause(room);
  }

  // While paused, endsAt is stale: show the time that will be left on resume.
  const endsAtNow = (room) => (room.paused ? Date.now() + (room.pausedRemaining || 0) : room.endsAt);
  // Sent last: the phase events above it make the client clear its paused flag.
  function emitPaused(socket, room) {
    if (room.paused && ['countdown', 'preview', 'question'].includes(room.phase)) socket.emit('game:paused');
  }
  function emitCurrentToHost(socket, room) {
    socket.emit('room:setup', setupOf(room));
    sendPlayers(room);
    const q = currentQ(room);
    if (room.phase === 'countdown') socket.emit('game:countdown', { n: room.countN });
    else if (room.phase === 'preview') socket.emit('game:preview', questionPublic(q, room.qIndex, room.quiz.questions.length));
    else if (room.phase === 'question') { socket.emit('game:question', questionPublic(q, room.qIndex, room.quiz.questions.length, { endsAt: endsAtNow(room) })); socket.emit('game:answered', answeredStats(room)); }
    else if (room.phase === 'results') socket.emit('game:results', Object.assign(resultsSnapshot(room), { question: questionPublic(q, room.qIndex, room.quiz.questions.length) })); // a reloaded page has forgotten the question
    else if (room.phase === 'winner') socket.emit('game:over', gameOver(room));
    emitPaused(socket, room);
    socket.emit('game:empty', { empty: !!room.empty });
  }
  function emitCurrentToPlayer(socket, room, player) {
    if (!isPlaying(room, player)) return emitPaused(socket, room); // the phone knows what it waits for
    const q = currentQ(room);
    const slim = (o) => { const x = Object.assign({}, o); delete x.image; delete x.video; return x; };
    if (room.phase === 'preview') socket.emit('game:preview', slim(questionPublic(q, room.qIndex, room.quiz.questions.length)));
    else if (room.phase === 'question') { socket.emit('game:question', slim(questionPublic(q, room.qIndex, room.quiz.questions.length, { endsAt: endsAtNow(room) }))); if (room.answers.has(player.id)) socket.emit('you:locked'); }
    else if (room.phase === 'results') socket.emit('you:result', resultFor(room, player));
    else if (room.phase === 'winner') socket.emit('game:over', gameOver(room));
    emitPaused(socket, room);
  }

  // In the lobby, a player whose phone is offline is removed after a while.
  function scheduleRemoval(room, player) {
    clearTimeout(player.removeT);
    player.removeT = setTimeout(() => {
      // re-check the phase when the timer FIRES, not just when it was armed
      if (!player.connected && room.phase === 'lobby') { removePlayer(room, player); sendPlayers(room); if (room.mode === 'teams') sendSetup(room); persist(room); }
    }, PLAYER_GRACE_MS);
  }
  function removePlayer(room, player) {
    clearTimeout(player.removeT); player.removeT = null;
    room.players.delete(player.id);
    store.removePhoto(room.pin, player.id);
  }
  // Somebody left or was removed during a question: don't wait for their answer
  function recountAnswers(room) {
    if (room.phase !== 'question' || room.paused) return;
    const stats = answeredStats(room);
    if (room.hostSocketId) io.to(room.hostSocketId).emit('game:answered', stats);
    if (stats.total > 0 && stats.count >= stats.total) endQuestion(room);
  }

  // Everybody has to join again, with their names filled in if they still fit
  function clearPlayers(room, why) {
    for (const p of room.players.values()) if (p.removeT) clearTimeout(p.removeT);
    store.removePhotos(room.pin);
    room.players = new Map(); room.answers = new Map();
    io.to(room.pin).emit('room:cleared', { why });
    // take the old players' connections out of the room, otherwise anyone who
    // doesn't join again still receives the next game's questions
    for (const sid of [...(io.sockets.adapter.rooms.get(room.pin) || [])]) {
      const old = io.sockets.sockets.get(sid);
      if (old && old.data.role === 'player') { old.leave(room.pin); old.data = { pin: null, role: null, playerId: null }; }
    }
    sendPlayers(room, []);
  }
  // What a phone needs to know when it joins or comes back
  const joined = (room, p) => ({ ok: true, playerId: p.id, token: p.token, name: p.name, avatar: p.avatar || null, waitsFor: waitsFor(room, p), lobby: room.phase === 'lobby', setup: setupOf(room), team: p.team });

  function scheduleHostGrace(room) {
    if (room.hostGraceT) clearTimeout(room.hostGraceT);
    room.hostGraceT = setTimeout(() => {
      if (!room.hostConnected) { clearRoomTimer(room); io.to(room.pin).emit('host:left'); rooms.delete(room.pin); drop(room.pin); }
    }, HOST_GRACE_MS);
  }

  // load bundled + durable (Redis) quizzes before serving
  try { await QZ.refresh(); } catch (e) { console.error('[quizzes] initial load failed', e.message); }

  // ---- rehydrate from Redis on boot ----
  try {
    const saved = await store.loadAll();
    for (const s of saved) {
      // never fall back to another quiz: a deleted one can't be played on, only finished
      const quiz = QZ.find(s.quizId) || { id: s.quizId, title: 'Raderat quiz', questions: [] };
      const players = new Map();
      (s.players || []).forEach((p) => players.set(p.id, Object.assign({}, p, { socketId: null, connected: false })));
      const room = { pin: s.pin, hostToken: s.hostToken || null, quiz, mode: s.mode || 'solo', timeFactor: s.timeFactor || 1, teams: s.teams || noTeams(MIN_TEAMS), hostSocketId: null, hostConnected: false, phase: s.phase, qIndex: s.qIndex || 0, players, answers: new Map(s.answers || []), startedAt: s.startedAt || 0, endsAt: s.endsAt || 0, activeQ: s.activeQ || null, paused: !!s.paused, pausedRemaining: s.pausedRemaining || 0, pausedElapsed: s.pausedElapsed || 0, countN: s.countN || 3, timer: null, countdownT: null, previewT: null, hostGraceT: null };
      rooms.set(room.pin, room);
      scheduleHostGrace(room);
      if (room.phase === 'lobby') for (const p of players.values()) scheduleRemoval(room, p);
      room.autoPaused = !!s.autoPaused;
      checkEmpty(room);
      const now = Date.now();
      if (['countdown', 'preview'].includes(room.phase) && !quiz.questions[room.qIndex]) { endGame(room); continue; }
      if (room.paused && ['countdown', 'preview', 'question'].includes(room.phase)) continue; // waits for host:unpause
      if (room.phase === 'question') {
        if (room.endsAt > now + 300) room.timer = setTimeout(() => endQuestion(room), room.endsAt - now);
        else endQuestion(room);
      } else if (room.phase === 'countdown' || room.phase === 'preview') {
        startPreview(room);
      }
    }
    if (saved.length) console.log(`[store] rehydrated ${saved.length} room(s) from ${store.label}`);
  } catch (e) { console.error('[store] rehydrate failed', e.message); }

  io.on('connection', (socket) => {
    socket.data = { pin: null, role: null, playerId: null };

    // The room this socket currently hosts, or undefined.
    const hostRoom = () => {
      const room = rooms.get(socket.data.pin);
      return room && socket.data.role === 'host' && room.hostSocketId === socket.id ? room : undefined;
    };

    socket.on('host:create', async ({ quizId } = {}, cb) => {
      await QZ.refresh();
      const pin = makePin(rooms);
      const hostToken = newToken();
      const room = { pin, hostToken, quiz: getQuiz(quizId), mode: 'solo', timeFactor: 1, teams: noTeams(MIN_TEAMS), hostSocketId: socket.id, hostConnected: true, phase: 'lobby', qIndex: 0, players: new Map(), answers: new Map(), startedAt: 0, endsAt: 0, timer: null, countdownT: null, previewT: null, hostGraceT: null };
      rooms.set(pin, room);
      socket.join(pin); socket.data.pin = pin; socket.data.role = 'host';
      persist(room);
      cb && cb({ ok: true, pin, token: hostToken, quizzes: quizMeta(), quiz: { id: room.quiz.id, title: room.quiz.title } });
    });

    socket.on('host:resume', async ({ pin, token, standby } = {}, cb) => {
      const room = rooms.get(String(pin || '').trim());
      if (!room) return cb && cb({ ok: false });
      // only the original host (with the token from host:create) may resume
      if (!room.hostToken || token !== room.hostToken) return cb && cb({ ok: false });
      await QZ.refresh();
      const active = room.hostSocketId !== socket.id && io.sockets.sockets.get(room.hostSocketId);
      // a tab that was replaced and then reconnects must not steal the game back
      if (standby && active) {
        socket.data.pin = room.pin; socket.data.role = 'standby';
        return cb && cb({ ok: true, standby: true });
      }
      if (active) {
        active.leave(room.pin); active.data.role = 'standby';
        active.emit('host:moved');
      }
      room.hostSocketId = socket.id; room.hostConnected = true;
      if (room.hostGraceT) { clearTimeout(room.hostGraceT); room.hostGraceT = null; }
      socket.join(room.pin); socket.data.pin = room.pin; socket.data.role = 'host';
      cb && cb({ ok: true, pin: room.pin, quizzes: quizMeta(), quiz: { id: room.quiz.id, title: room.quiz.title }, phase: room.phase });
      emitCurrentToHost(socket, room);
    });

    // The chosen quiz is gone (deleted in /admin): say so instead of starting another.
    const quizMissing = (room) => {
      socket.emit('host:quizMissing', { title: room.quiz.title, quizzes: quizMeta() });
    };

    // the host tab stays open while quizzes are edited in another tab
    socket.on('host:quizzes', async (cb) => {
      if (!hostRoom() || typeof cb !== 'function') return;
      await QZ.refresh();
      cb({ quizzes: quizMeta() });
    });

    socket.on('host:setQuiz', async ({ quizId } = {}) => {
      const room = hostRoom();
      if (!room || room.phase !== 'lobby') return;
      await QZ.refresh();
      if (room.phase !== 'lobby') return;
      const picked = QZ.find(quizId);
      if (!picked) return quizMissing(room);
      room.quiz = picked;
      io.to(room.pin).emit('room:quiz', { id: room.quiz.id, title: room.quiz.title });
      persist(room);
    });

    // Everybody for themselves or in teams, how many teams, and how long time
    socket.on('host:setup', ({ mode, teams, timeFactor } = {}) => {
      const room = hostRoom();
      if (!room || room.phase !== 'lobby') return;
      if (MODES.includes(mode) && mode !== room.mode) {
        // a team's name is not a person's name, so here everybody has to join again
        const again = mode === 'shared' || room.mode === 'shared';
        room.mode = mode;
        if (again && room.players.size) clearPlayers(room, mode);
      }
      if (TIME_FACTORS.includes(timeFactor)) room.timeFactor = timeFactor;
      if (Number.isInteger(teams) && teams >= MIN_TEAMS && teams <= TEAMS.length) {
        room.teams = noTeams(teams);
        const homeless = [...room.players.values()].filter((p) => p.team >= teams);
        for (const p of homeless) p.team = null;
        for (const p of homeless) setTeam(room, p, smallestTeam(room));
      }
      sendSetup(room);
      sendPlayers(room);
      persist(room);
    });
    socket.on('host:team', ({ id, team } = {}) => {
      const room = hostRoom();
      const player = room && room.players.get(id);
      if (!player || room.mode !== 'teams' || !hasTeam(room, team)) return;
      if (mustChoose(room, player)) enterTeam(room, player, team); else setTeam(room, player, team);
      sendSetup(room);
      sendPlayers(room);
      if (room.phase === 'results') emitCurrentToHost(socket, room); // the list on the screen
      persist(room);
    });
    socket.on('player:team', ({ team } = {}, cb) => {
      const room = rooms.get(socket.data.pin);
      const player = room && room.players.get(socket.data.playerId);
      const ok = !!player && room.mode === 'teams' && (room.phase === 'lobby' || mustChoose(room, player)) && (team === 'random' || hasTeam(room, team));
      if (ok) {
        if (team === 'random') { player.team = null; team = smallestTeam(room); }
        if (mustChoose(room, player)) enterTeam(room, player, team); else setTeam(room, player, team);
        sendSetup(room);
        sendPlayers(room);
        if (room.phase === 'results' && room.hostSocketId) io.to(room.hostSocketId).emit('game:results', resultsSnapshot(room)); // the new team
        persist(room);
      }
      if (typeof cb === 'function') cb({ ok });
    });

    socket.on('host:start', async () => {
      const room = hostRoom();
      if (!room || room.phase !== 'lobby' || ![...room.players.values()].some((p) => p.connected)) return;
      // pull the latest saved version of the selected quiz so /admin edits take effect
      await QZ.refresh();
      if (room.phase !== 'lobby') return;
      const fresh = QZ.find(room.quiz.id);
      if (!fresh) return quizMissing(room);
      room.quiz = fresh; io.to(room.pin).emit('room:quiz', { id: fresh.id, title: fresh.title });
      // cancel pending lobby removals so nobody disappears once the game is running
      for (const p of room.players.values()) {
        if (p.removeT) { clearTimeout(p.removeT); p.removeT = null; }
        p.score = 0; p.streak = 0;
        p.from = p.connected ? 0 : AWAY; // whoever has gone home is not in the game
      }
      room.teams = noTeams(room.teams.length);
      if (room.mode === 'teams') {
        // those who haven't chosen fill up the smallest teams (who is offline chooses when back)
        for (const p of room.players.values()) if (p.team == null && p.connected) setTeam(room, p, smallestTeam(room));
        sendPlayers(room);
      }
      startCountdown(room, 0);
    });
    socket.on('host:reveal', () => { const room = hostRoom(); if (room && room.phase === 'question') endQuestion(room); });
    socket.on('host:pause', () => {
      const room = hostRoom();
      if (room) pause(room);
    });
    socket.on('host:unpause', () => {
      const room = hostRoom();
      if (!room) return;
      if (room.empty) {
        const here = online(room);
        if (!here.length) return;
        setEmpty(room, false);
        // only new players, who start with the next question
        if (room.phase === 'results' || !here.some((p) => isPlaying(room, p))) return goOn(room);
      }
      unpause(room);
    });
    socket.on('host:skip', () => {
      const room = hostRoom();
      if (!room || (room.phase !== 'question' && room.phase !== 'preview' && room.phase !== 'countdown')) return;
      clearRoomTimer(room); room.paused = false;
      goOn(room);
    });
    socket.on('host:end', () => {
      const room = hostRoom();
      if (!room || room.phase === 'lobby' || room.phase === 'winner') return;
      endGame(room);
    });
    socket.on('host:reset', () => {
      const room = hostRoom();
      if (!room) return;
      clearRoomTimer(room); room.paused = false;
      room.qIndex = 0; room.phase = 'lobby'; room.teams = noTeams(room.teams.length);
      clearPlayers(room);
      sendSetup(room);
      socket.emit('room:reset'); // straight to the host that requested it
      persist(room);
    });
    socket.on('host:next', () => {
      const room = hostRoom();
      if (!room || room.phase !== 'results') return;
      goOn(room);
    });
    socket.on('host:restart', () => {
      const room = hostRoom();
      if (!room) return;
      clearRoomTimer(room);
      room.phase = 'lobby'; room.qIndex = 0; room.answers = new Map(); room.teams = noTeams(room.teams.length);
      for (const p of room.players.values()) {
        p.score = 0; p.streak = 0; p.from = 0;
        if (!p.connected) scheduleRemoval(room, p); // gone home, or just a locked phone
      }
      io.to(room.pin).emit('room:reset');
      sendSetup(room);
      sendPlayers(room);
      persist(room);
    });

    socket.on('host:kick', ({ id } = {}) => {
      const room = hostRoom();
      const player = room && room.players.get(id);
      if (!player) return;
      removePlayer(room, player);
      const old = io.sockets.sockets.get(player.socketId);
      if (old) { old.emit('you:removed'); old.leave(room.pin); old.data = { pin: null, role: null, playerId: null }; }
      sendPlayers(room);
      if (room.mode === 'teams') sendSetup(room);
      if (room.phase === 'question') { room.answers.delete(id); recountAnswers(room); }
      else if (room.phase === 'results') emitCurrentToHost(socket, room); // the list on the screen
      checkEmpty(room);
      persist(room);
    });

    // The phone asks before joining, to know if it wants a person's or a team's name
    socket.on('room:info', ({ pin } = {}, cb) => {
      const room = rooms.get(String(pin || '').trim());
      if (typeof cb === 'function') cb({ mode: room ? room.mode : null });
    });

    socket.on('player:join', ({ pin, name, avatar } = {}, cb) => {
      const room = rooms.get(String(pin || '').trim());
      if (!room) return cb && cb({ error: 'Fel PIN — kolla storbilden' });
      const clean = String(name || '').trim().slice(0, 18);
      if (!clean) return cb && cb({ error: room.mode === 'shared' ? 'Skriv ett lagnamn' : 'Skriv ett smeknamn' });
      // one player per connection; the same request again gets the same answer
      const mine = (rooms.get(socket.data.pin) || room).players.get(socket.data.playerId);
      if (mine && socket.data.pin === room.pin && mine.name === clean) return cb && cb(joined(room, mine));
      if (mine || hostRoom()) return cb && cb({ error: 'Du är redan med i ett spel' });
      const taken = [...room.players.values()].find((p) => p.name.toLowerCase() === clean.toLowerCase());
      if (taken && taken.from === AWAY && !taken.connected) removePlayer(room, taken);
      else if (taken) return cb && cb({ error: 'Namnet är taget' });
      const id = newId(); const token = newToken();
      const av = cleanAvatar(avatar);
      const player = { id, name: clean, initial: clean[0].toUpperCase(), color: colorFor(clean), avatar: av, score: 0, streak: 0, token, from: firstQuestion(room), team: null, socketId: socket.id, connected: true };
      if (mustChoose(room, player)) player.from = AWAY; // chooses a team first
      room.players.set(id, player);
      socket.join(room.pin); socket.data.pin = room.pin; socket.data.role = 'player'; socket.data.playerId = id;
      persist(room);
      if (isPhoto(av)) store.savePhoto(room.pin, id, av);
      cb && cb(joined(room, player));
      sendPlayers(room);
      if (room.phase !== 'lobby') emitCurrentToPlayer(socket, room, player);
    });

    socket.on('player:rejoin', ({ pin, token }, cb) => {
      const room = rooms.get(String(pin || '').trim());
      if (!room) return cb && cb({ error: 'Spelet finns inte längre' });
      const player = [...room.players.values()].find((p) => p.token === token);
      if (!player) return cb && cb({ error: 'Du har varit borta ett tag. Gå med igen.', joinAgain: true });
      if (player.removeT) { clearTimeout(player.removeT); player.removeT = null; }
      player.socketId = socket.id; player.connected = true;
      if (player.from === AWAY && !mustChoose(room, player)) { player.from = firstQuestion(room); persist(room); }
      socket.join(room.pin); socket.data.pin = room.pin; socket.data.role = 'player'; socket.data.playerId = player.id;
      cb && cb(joined(room, player));
      sendPlayers(room);
      if (room.mode === 'teams' && room.phase === 'lobby') sendSetup(room);
      if (room.phase === 'question' && room.hostSocketId) io.to(room.hostSocketId).emit('game:answered', answeredStats(room));
      emitCurrentToPlayer(socket, room, player);
      playerIsBack(room, player);
    });

    socket.on('player:answer', ({ answer, key } = {}, cb) => {
      const reply = (ok) => { if (typeof cb === 'function') cb({ ok }); };
      const room = rooms.get(socket.data.pin);
      const id = socket.data.playerId;
      if (!room || room.phase !== 'question' || room.paused || !id || !isPlaying(room, room.players.get(id) || { from: AWAY })) return reply(false);
      const q = currentQ(room);
      if (key && key !== q.key) return reply(false); // late answer to an earlier question
      if (room.answers.has(id)) return reply(true);
      const n = (q.choices && q.choices.length) || 2;
      const okIdx = (x) => Number.isInteger(x) && x >= 0 && x < n;
      if (q.type === 'closest') {
        if (typeof answer !== 'number' || !isFinite(answer)) return reply(false);
        answer = Math.max(q.min, Math.min(q.max, Math.round(answer)));
      } else if (q.type === 'map') {
        if (!answer || !Number.isFinite(answer.lat) || !Number.isFinite(answer.lon)) return reply(false);
        answer = MAP.clampTo(q.area, answer);
      } else if (q.type === 'order') {
        if (!Array.isArray(answer) || answer.length !== n || new Set(answer).size !== n || !answer.every(okIdx)) return reply(false);
      } else if (q.type === 'multi') {
        if (!Array.isArray(answer) || answer.length === 0 || answer.length > n) return reply(false);
        answer = [...new Set(answer)];
        if (!answer.every(okIdx)) return reply(false);
      } else if (!okIdx(answer)) return reply(false);
      room.answers.set(id, { answer, timeMs: Date.now() - room.startedAt });
      reply(true);
      socket.emit('you:locked');
      const stats = answeredStats(room);
      if (room.hostSocketId) io.to(room.hostSocketId).emit('game:answered', stats);
      persist(room);
      if (stats.total > 0 && stats.count >= stats.total) endQuestion(room);
    });

    socket.on('disconnect', () => {
      const room = rooms.get(socket.data.pin);
      if (!room) return;
      if (socket.data.role === 'player' && socket.data.playerId) {
        const player = room.players.get(socket.data.playerId);
        // Only act if this socket is still the player's CURRENT one. On mobile the
        // OS often closes the old socket AFTER the client already reconnected on a
        // new one; without this guard that late event marks a live player offline,
        // gets their answers thrown away and eventually deletes them mid-game.
        if (player && player.socketId === socket.id) {
          player.connected = false; player.socketId = null;
          if (room.phase === 'lobby') scheduleRemoval(room, player);
          sendPlayers(room);
          if (room.mode === 'teams' && room.phase === 'lobby') sendSetup(room);
          recountAnswers(room);
          checkEmpty(room);
          persist(room);
        }
      } else if (socket.data.role === 'host' && room.hostSocketId === socket.id) {
        // same guard as for players: ignore a late close of an already replaced socket
        room.hostConnected = false; room.hostSocketId = null;
        scheduleHostGrace(room);
        // another host tab is still open: let it take over
        for (const other of io.sockets.sockets.values()) {
          if (other.id !== socket.id && other.data.role === 'standby' && other.data.pin === room.pin) { other.emit('host:available'); break; }
        }
      }
    });
  });

  if (!dev && !process.env.ADMIN_PASSWORD) console.warn('[admin] ADMIN_PASSWORD saknas: /admin är låst tills den är satt');
  httpServer.listen(port, () => console.log(`> Mild Quiz on http://localhost:${port} [storage: ${store.label}]`));
});

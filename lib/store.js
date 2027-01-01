// Optional durable storage for game rooms.
// If REDIS_URL is set, rooms are mirrored to Redis (e.g. Upstash) so a server
// restart can rehydrate live games. Without it, everything stays in memory.
// MQ_REDIS_MOCK=1 swaps in an in-memory ioredis mock (used by tests).
let client = null;
const useMock = process.env.MQ_REDIS_MOCK === '1';
const REDIS_URL = process.env.REDIS_URL;

if (useMock) {
  try { const Mock = require('ioredis-mock'); client = new Mock(); } catch (e) { console.error('[store] ioredis-mock missing', e.message); }
} else if (REDIS_URL) {
  try {
    const Redis = require('ioredis');
    // tolerate stray quotes/whitespace from copy-paste
    const url = REDIS_URL.trim().replace(/^['"]+|['"]+$/g, '');
    try {
      const u = new URL(url);
      const pw = decodeURIComponent(u.password || '');
      const scheme = u.protocol.replace(':', '');
      const user = u.username || '(none)';
      const port = u.port || '(default)';
      console.log('[store] redis config: scheme=' + scheme + ' host=' + u.hostname + ':' + port + ' user=' + user + ' passLen=' + pw.length);
      if (u.protocol === 'redis:') console.warn('[store] note: URL uses redis:// (no TLS). Upstash needs rediss:// (add an extra s).');
    } catch (e) { console.warn('[store] REDIS_URL is not a valid URL - check for spaces/quotes/missing rediss://'); }
    client = new Redis(url);
    client.on('error', (e) => console.error('[store] redis error', e.message));
    client.on('connect', () => console.log('[store] redis connected ✓'));
  } catch (e) { console.error('[store] ioredis missing — running in-memory only', e.message); }
}

const KEY = (pin) => `mq:room:${pin}`;
const SET = 'mq:rooms';
const PHOTOS = (pin) => `mq:photos:${pin}`; // hash: player id -> selfie, written once per player
const TTL = 6 * 3600; // seconds
const saving = new Map(); // pin -> { room, done } while a write is running
const QUIZZES = 'mq:quizzes'; // hash: id -> quiz JSON (custom quizzes from /admin)
const QUIZ_TIMEOUT_MS = 8000; // ioredis retries for ~40 s on its own

function withTimeout(promise, ms) {
  let t;
  const timeout = new Promise((_, reject) => { t = setTimeout(() => reject(new Error('Redis svarar inte')), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

function serialize(room) {
  return {
    pin: room.pin,
    hostToken: room.hostToken || null,
    quizId: room.quiz.id,
    mode: room.mode, timeFactor: room.timeFactor, teams: room.teams,
    phase: room.phase,
    qIndex: room.qIndex,
    startedAt: room.startedAt || 0,
    endsAt: room.endsAt || 0,
    players: [...room.players.values()].map((p) => ({
      id: p.id, name: p.name, initial: p.initial, color: p.color,
      avatar: p.avatar && p.avatar.startsWith('data:') ? null : p.avatar || null, // photos: savePhoto
      score: p.score, streak: p.streak, token: p.token, last: p.last || null, from: p.from || 0,
      team: p.team ?? null, here: p.here || null,
    })),
    answers: [...room.answers.entries()],
    activeQ: room.activeQ || null,
    paused: !!room.paused, autoPaused: !!room.autoPaused, pausedRemaining: room.pausedRemaining || 0, pausedElapsed: room.pausedElapsed || 0, countN: room.countN || 0,
  };
}

module.exports = {
  enabled: !!client,
  label: useMock ? 'mock' : (REDIS_URL ? 'redis' : 'memory'),
  // One write at a time per room. Changes made while a write is running (many
  // answers at once) end up together in the next one.
  save(room) {
    if (!client) return Promise.resolve();
    const running = saving.get(room.pin);
    if (running) { running.room = room; return running.done; }
    const slot = { room };
    saving.set(room.pin, slot);
    slot.done = (async () => {
      while (slot.room) {
        const next = slot.room; slot.room = null;
        try {
          await client.set(KEY(next.pin), JSON.stringify(serialize(next)), 'EX', TTL);
          await client.sadd(SET, next.pin);
        } catch (e) { /* non-fatal */ }
      }
      saving.delete(room.pin);
    })();
    return slot.done;
  },
  async remove(pin) {
    if (!client) return;
    const running = saving.get(pin);
    if (running) { running.room = null; await running.done; } // a late write must not bring it back
    try { await client.del(KEY(pin), PHOTOS(pin)); await client.srem(SET, pin); } catch (e) {}
  },
  async savePhoto(pin, id, photo) {
    if (!client) return;
    try { await client.hset(PHOTOS(pin), id, photo); await client.expire(PHOTOS(pin), TTL); } catch (e) { /* non-fatal */ }
  },
  async removePhoto(pin, id) {
    if (!client) return;
    try { await client.hdel(PHOTOS(pin), id); } catch (e) {}
  },
  async removePhotos(pin) {
    if (!client) return;
    try { await client.del(PHOTOS(pin)); } catch (e) {}
  },
  async loadAll() {
    if (!client) return [];
    try {
      const pins = await client.smembers(SET);
      const out = [];
      for (const pin of pins) {
        const raw = await client.get(KEY(pin));
        if (raw) {
          const room = JSON.parse(raw);
          const photos = await client.hgetall(PHOTOS(pin));
          (room.players || []).forEach((p) => { if (photos[p.id]) p.avatar = photos[p.id]; });
          out.push(room);
        }
        else await client.srem(SET, pin);
      }
      return out;
    } catch (e) { return []; }
  },

  // ---- durable custom quizzes (created/edited in /admin) ----
  // Unlike the room functions these THROW on failure: the caller must be able to
  // tell the user that a quiz was not saved, and must not mistake "Redis is
  // unreachable" for "there are no custom quizzes".
  async saveQuiz(quiz) {
    if (!client) return;
    await withTimeout(client.hset(QUIZZES, quiz.id, JSON.stringify(quiz)), QUIZ_TIMEOUT_MS);
  },
  // One cheap read that proves the database answers. Throws if it doesn't.
  async check() {
    if (!client) throw new Error('REDIS_URL saknas');
    await withTimeout(client.hlen(QUIZZES), QUIZ_TIMEOUT_MS);
  },
  // Like saveQuiz, but never replaces: returns the quiz already stored under the
  // id, or null if this one was added.
  async addQuiz(quiz) {
    if (!client) return null;
    if (await withTimeout(client.hsetnx(QUIZZES, quiz.id, JSON.stringify(quiz)), QUIZ_TIMEOUT_MS)) return null;
    const s = await withTimeout(client.hget(QUIZZES, quiz.id), QUIZ_TIMEOUT_MS);
    try { return JSON.parse(s) || {}; } catch (e) { return {}; }
  },
  async removeQuiz(id) {
    if (!client) return;
    await withTimeout(client.hdel(QUIZZES, id), QUIZ_TIMEOUT_MS);
  },
  async loadQuizzes() {
    if (!client) return [];
    const h = await withTimeout(client.hgetall(QUIZZES), QUIZ_TIMEOUT_MS);
    return Object.values(h || {}).map((s) => { try { return JSON.parse(s); } catch (e) { return null; } }).filter(Boolean);
  },
};

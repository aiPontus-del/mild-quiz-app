// Shared quiz store (server-side). Bundled quizzes live as JSON files in
// quizzes/ (committed to git, so they survive every rebuild). Quizzes created
// or edited in /admin are stored durably in Redis when REDIS_URL is set
// (custom quizzes override a bundled quiz with the same id). Without Redis we
// fall back to writing JSON files to disk — fine locally, but on an ephemeral
// host those live edits vanish on restart.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const MAP = require('./map');
const DIR = path.join(process.cwd(), 'quizzes');

const MIN_TIME = 5, MAX_TIME = 300; // seconds per question
// '' and null are missing numbers, not 0
const num = (v) => (v === '' || v == null ? NaN : Number(v));

function normQuestion(q) {
  return {
    type: q.type || 'single',
    text: q.text,
    choices: q.type === 'truefalse' ? (q.choices || ['Sant', 'Falskt']) : q.choices,
    correct: q.correct,
    answer: q.answer != null ? Number(q.answer) : undefined,
    min: q.min != null ? Number(q.min) : undefined,
    max: q.max != null ? Number(q.max) : undefined,
    unit: q.unit || null,
    ...(q.type === 'map' ? { area: q.area, lat: Number(q.lat), lon: Number(q.lon), place: q.place || null } : {}),
    ...(q.type === 'order' ? { facts: q.facts || null } : {}),
    timeLimit: Math.min(MAX_TIME, Math.max(MIN_TIME, Number(q.timeLimit) || 20)), // older quizzes may hold odd values
    image: q.image || null,
    video: q.video || null,
    double: !!q.double,
  };
}

function readDisk() {
  try {
    return fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => {
      try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); }
      catch (e) { return null; }
    }).filter(Boolean);
  } catch (e) { return []; }
}

function mergeById(disk, custom) {
  const map = new Map();
  disk.forEach((q) => { if (q && q.id) map.set(q.id, q); });
  custom.forEach((q) => { if (q && q.id) map.set(q.id, q); }); // custom overrides bundled
  return [...map.values()];
}

let rawCache = null; // merged raw quizzes
let cache = null;    // merged + normalized quizzes
let stale = false;   // true when the last read failed, so quizzes may be missing
let lastCustom = []; // custom quizzes from the last successful Redis read

function rebuild(raw) {
  rawCache = raw;
  cache = raw.map((d) => ({ ...d, questions: (d.questions || []).map(normQuestion) }));
  return cache;
}

// Sync fallback (disk only) — used if something asks for a quiz before the
// first async refresh has run. The async refresh layers Redis on top.
function loadDiskOnly() { return rebuild(readDisk()); }

// Async: read bundled files + durable Redis quizzes and rebuild the cache.
async function refresh() {
  const disk = readDisk();
  // If Redis is unreachable, keep the custom quizzes we already know about.
  // Dropping them would make get() fall back to the wrong quiz mid-evening.
  try { lastCustom = await store.loadQuizzes(); stale = false; }
  catch (e) {
    stale = true; console.error('[quizzes] could not read custom quizzes', e.message); }
  return rebuild(mergeById(disk, lastCustom));
}

function all() { return cache || loadDiskOnly(); }
function find(id) { return all().find((q) => q.id === id) || null; }
function get(id) { return find(id) || all()[0]; } // default quiz for a new room
function meta() { return all().map((q) => ({ id: q.id, title: q.title, count: q.questions.length })); }
function rawList() { if (!rawCache) loadDiskOnly(); return rawCache.slice().sort((a, b) => (a.title || '').localeCompare(b.title || '')); }
function rawOne(id) { if (!rawCache) loadDiskOnly(); return rawCache.find((q) => q.id === id) || null; }

// How the admin list may treat a quiz. Without Redis every quiz is a file on disk.
function origin(id) {
  if (!store.enabled) return { custom: true, bundled: false };
  return { custom: lastCustom.some((q) => q.id === id), bundled: readDisk().some((q) => q.id === id) };
}
const isStale = () => stale;

// Changes when the content changes. Lets save() notice that somebody else has
// saved the quiz since it was opened.
function version(quiz) { return crypto.createHash('sha1').update(JSON.stringify(cleanQuiz(quiz))).digest('hex'); }

function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40); }

function validate(quiz) {
  if (!quiz || typeof quiz !== 'object') return 'Ogiltigt quiz';
  if (!quiz.title || !String(quiz.title).trim()) return 'Titel saknas';
  const qs = quiz.questions;
  if (!Array.isArray(qs) || qs.length === 0) return 'Minst en fråga krävs';
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    if (!q.text || !String(q.text).trim()) return `Fråga ${i + 1}: text saknas`;
    const type = q.type || 'single';
    if (!['single', 'truefalse', 'multi', 'closest', 'map', 'order', 'blur'].includes(type)) return `Fråga ${i + 1}: okänd frågetyp`;
    if (q.timeLimit != null) {
      const t = num(q.timeLimit);
      if (!(t >= MIN_TIME && t <= MAX_TIME)) return `Fråga ${i + 1}: tiden måste vara mellan ${MIN_TIME} och ${MAX_TIME} sekunder`;
    }
    if (type === 'closest') {
      const a = num(q.answer), mn = num(q.min), mx = num(q.max);
      if (!isFinite(a)) return `Fråga ${i + 1}: ange rätt svar (en siffra)`;
      if (!isFinite(mn) || !isFinite(mx) || mn >= mx) return `Fråga ${i + 1}: ogiltigt intervall (min måste vara mindre än max)`;
      if (![a, mn, mx].every(Number.isInteger)) return `Fråga ${i + 1}: använd heltal, spelarna kan inte gissa på decimaler`;
      if (a < mn || a > mx) return `Fråga ${i + 1}: rätt svar ligger utanför intervallet`;
    } else if (type === 'map') {
      if (!Object.hasOwn(MAP.AREAS, q.area)) return `Fråga ${i + 1}: välj karta`;
      const place = { lat: num(q.lat), lon: num(q.lon) };
      if (!isFinite(place.lat) || !isFinite(place.lon)) return `Fråga ${i + 1}: markera rätt plats på kartan`;
      if (!MAP.inside(q.area, place)) return `Fråga ${i + 1}: rätt plats ligger utanför kartan`;
    } else if (type === 'truefalse') {
      if (![0, 1].includes(q.correct)) return `Fråga ${i + 1}: välj Sant eller Falskt`;
    } else {
      if (!Array.isArray(q.choices) || q.choices.length !== 4) return `Fråga ${i + 1}: måste ha 4 alternativ`;
      if (q.choices.some((c) => !String(c).trim())) return `Fråga ${i + 1}: tomt svarsalternativ`;
      if (type === 'blur' && !String(q.image || '').trim()) return `Fråga ${i + 1}: lägg till bilden som ska vara suddig`;
      if (type === 'order') {
        if (new Set(q.choices.map((c) => String(c).trim().toLowerCase())).size !== 4) return `Fråga ${i + 1}: två saker heter likadant`;
      } else if (type === 'multi') {
        if (!Array.isArray(q.correct) || q.correct.length === 0) return `Fråga ${i + 1}: markera minst ett rätt svar`;
        if (q.correct.some((c) => ![0, 1, 2, 3].includes(c))) return `Fråga ${i + 1}: ogiltigt rätt svar`;
      } else if (![0, 1, 2, 3].includes(q.correct)) {
        return `Fråga ${i + 1}: markera ett rätt svar`;
      }
    }
  }
  return null;
}

function cleanQuiz(quiz) {
  const id = slug(quiz.id || quiz.title) || (quiz.id ? '' : 'quiz'); // a title may be only emojis
  return {
    id,
    title: String(quiz.title).trim(),
    description: String(quiz.description || '').trim(),
    questions: quiz.questions.map((q) => {
      const type = q.type || 'single';
      const out = { type, text: String(q.text).trim(), timeLimit: Number(q.timeLimit) || 20 };
      if (type === 'closest') { out.answer = Number(q.answer); out.min = Number(q.min); out.max = Number(q.max); if (q.unit) out.unit = String(q.unit).trim(); }
      else if (type === 'map') { out.area = q.area; out.lat = Number(q.lat); out.lon = Number(q.lon); if (q.place && String(q.place).trim()) out.place = String(q.place).trim(); }
      else if (type === 'order') {
        out.choices = q.choices.map((c) => String(c).trim()); // in the right order
        const facts = out.choices.map((_, k) => String((q.facts || [])[k] ?? '').trim());
        if (facts.some(Boolean)) out.facts = facts;
      }
      else if (type === 'truefalse') { out.correct = q.correct; }
      else { out.choices = q.choices.map((c) => String(c).trim()); out.correct = q.correct; }
      if (q.image) out.image = String(q.image).trim();
      if (q.video) out.video = String(q.video).trim();
      if (q.double) out.double = true;
      return out;
    }),
  };
}

// Writes a new quiz without replacing one that exists. Returns the existing quiz
// if the id is taken, otherwise null.
async function addNew(clean) {
  const bundled = readDisk().find((q) => q.id === clean.id);
  if (bundled) return bundled;
  if (store.enabled) return store.addQuiz(clean);
  fs.writeFileSync(path.join(DIR, clean.id + '.json'), JSON.stringify(clean, null, 2), { encoding: 'utf8', flag: 'wx' });
  return null;
}

// The id comes from the title, so a new quiz can clash with an old one. Then it
// gets the next free number, in the title too so the host can tell them apart.
async function saveNew(clean) {
  const { id, title } = clean;
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? clean : { ...clean, id: `${id.slice(0, 36).replace(/-+$/, '')}-${n}`, title: `${title} (${n})` };
    const existing = await addNew(candidate);
    // Same content: a retry after a timeout or a double click, already saved.
    if (!existing || JSON.stringify(existing) === JSON.stringify(candidate)) return candidate;
  }
}

async function save(quiz) {
  const err = validate(quiz);
  if (err) return { error: err };
  let clean = cleanQuiz(quiz);
  if (!clean.id) return { error: 'Ogiltigt id' };
  if (quiz.id && (quiz.version || quiz.restore)) {
    await refresh();
    const current = rawOne(clean.id);
    // a backup only brings back what is missing, it never replaces
    if (quiz.restore && stale) return { error: 'Databasen svarar inte. Försök igen om en stund.', unavailable: true };
    if (quiz.restore && current && (origin(clean.id).custom || version(current) === version(clean))) return { ok: true, id: clean.id, skipped: true };
    if (quiz.version && current && version(current) !== quiz.version) {
      return { error: 'Någon annan har ändrat quizet sedan du öppnade det.', conflict: true };
    }
  }
  if (store.enabled) {
    try {
      if (quiz.id) await store.saveQuiz(clean);
      else clean = await saveNew(clean);
    }
    catch (e) {
      console.error('[quizzes] save failed', e.message);
      return { error: 'Quizet kunde inte sparas. Databasen svarar inte. Lämna sidan öppen och försök igen om en stund.', unavailable: true };
    }
    lastCustom = lastCustom.filter((q) => q.id !== clean.id).concat(clean);
  } else if (quiz.id) {
    fs.writeFileSync(path.join(DIR, clean.id + '.json'), JSON.stringify(clean, null, 2), 'utf8');
  } else {
    clean = await saveNew(clean);
  }
  await refresh();
  return { ok: true, id: clean.id };
}

async function remove(id) {
  const sid = slug(id);
  let found = false;
  if (store.enabled) {
    await refresh();
    const from = origin(sid);
    if (from.bundled && !from.custom && !stale) return { error: 'Medföljande quiz går inte att radera' };
    try { await store.removeQuiz(sid); }
    catch (e) {
      console.error('[quizzes] delete failed', e.message);
      return { error: 'Quizet kunde inte raderas. Databasen svarar inte. Försök igen om en stund.', unavailable: true };
    }
    lastCustom = lastCustom.filter((q) => q.id !== sid);
    found = true;
  } else {
    const p = path.join(DIR, sid + '.json');
    if (fs.existsSync(p)) { fs.unlinkSync(p); found = true; }
  }
  await refresh();
  return found ? { ok: true } : { error: 'Hittades inte' };
}

module.exports = { DIR, normQuestion, refresh, all, find, get, meta, rawList, rawOne, origin, isStale, version, save, remove, validate, slug,
  // back-compat: callers that used reload() synchronously still work (disk only);
  // prefer await refresh() to include Redis.
  reload: loadDiskOnly };

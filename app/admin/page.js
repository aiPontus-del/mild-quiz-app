'use client';
import { useEffect, useRef, useState } from 'react';
import { videoSite } from '@/lib/video';
import { AREAS } from '@/lib/map';
import WorldMap, { Pin } from '@/components/WorldMap';

const SHAPE_COLORS = ['#3FA4F5', '#FFAE38', '#EF5350', '#00BFA5'];
const blankQuestion = () => ({ type: 'single', text: '', choices: ['', '', '', ''], correct: 0, answer: '', min: 0, max: 100, unit: '', area: 'world', lat: '', lon: '', place: '', facts: ['', '', '', ''], timeLimit: 20, image: '', video: '', double: false });
const blankQuiz = () => ({ id: '', title: '', description: '', questions: [blankQuestion()] });

const label = { fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: '#9A988E' };
const input = { width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(0,0,0,.14)', fontSize: 15, fontFamily: 'inherit', background: '#fff' };
const btn = { border: 'none', cursor: 'pointer', borderRadius: 12, padding: '12px 20px', fontSize: 15, fontWeight: 800, fontFamily: 'inherit' };
const teal = { ...btn, background: 'linear-gradient(180deg,#00C9AC,#00A58F)', color: '#04211c' };
const ghost = { ...btn, background: '#fff', color: '#161616', border: '1px solid rgba(0,0,0,.14)' };

// Shows at once whether the link works on the big screen
function VideoCheck({ url }) {
  const [state, setState] = useState('');
  const site = videoSite(url);
  useEffect(() => { setState(''); }, [url]);
  const warn = (text) => <div role="alert" style={{ background: '#FFF3DC', color: '#7A4B00', borderRadius: 10, padding: '10px 14px', fontSize: 14 }}>{text}</div>;
  if (site) return warn(`Länkar från ${site} går inte att spela i quizet. Använd en direktlänk till en videofil, till exempel .mp4.`);
  return (
    <>
      {state === 'fel' && warn('Videon går inte att spela. Kontrollera att länken går direkt till en videofil, till exempel .mp4.')}
      <video src={url} controls preload="metadata" playsInline onLoadedMetadata={() => setState('ok')} onError={() => setState('fel')}
        style={{ display: state === 'fel' ? 'none' : 'block', maxHeight: 150, maxWidth: '100%', borderRadius: 10, background: '#000' }} />
    </>
  );
}

// The map has no names, so a place can also be pasted from Google Maps ("59.33, 18.06")
function MapEditor({ q, set }) {
  const [text, setText] = useState('');
  const has = q.lat !== '' && q.lon !== '';
  const paste = (value) => {
    setText(value);
    const m = value.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) set({ lat: Number(m[1]), lon: Number(m[2]) });
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <label style={{ flex: '1 1 130px' }}>
          <div style={label}>Karta</div>
          <select style={input} value={q.area} onChange={(e) => set({ area: e.target.value })}>
            {Object.entries(AREAS).map(([id, a]) => <option key={id} value={id}>{a.name}</option>)}
          </select>
        </label>
        <label style={{ flex: '2 1 200px' }}>
          <div style={label}>Platsens namn (visas med svaret)</div>
          <input style={input} value={q.place} onChange={(e) => set({ place: e.target.value })} placeholder="t.ex. Machu Picchu, Peru" />
        </label>
        <label style={{ flex: '2 1 200px' }}>
          <div style={label}>Koordinater (valfritt)</div>
          <input style={input} value={text} onChange={(e) => paste(e.target.value)} placeholder="Klistra in från Google Maps" />
        </label>
      </div>
      <WorldMap area={q.area} height={360} onPick={(p) => { setText(''); set(p); }} label="Karta. Tryck för att markera rätt plats."
        marks={has ? [{ key: 'facit', lat: Number(q.lat), lon: Number(q.lon), node: <Pin color="#00A58F" size={38} /> }] : []} />
      <div style={{ fontSize: 13, color: '#6E6C63' }}>
        {has ? `Rätt plats: ${Number(q.lat).toFixed(3)}, ${Number(q.lon).toFixed(3)}. ` : 'Tryck på kartan där rätt plats är. '}
        Närmast vinner, och alla får poäng efter hur nära de kom.
      </div>
    </div>
  );
}

const nr = (v) => (v === '' || v == null ? null : Number(v));

export default function AdminPage() {
  const [list, setList] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [info, setInfo] = useState('');
  const [stale, setStale] = useState(false); // the database did not answer, the list may be incomplete
  const opened = useRef('');                 // the quiz as it was when opened
  const dirty = !!editing && JSON.stringify(editing) !== opened.current;
  const mayLeave = () => !dirty || confirm('Du har ändringar som inte är sparade. Vill du kasta dem?');
  function open(quiz) { opened.current = JSON.stringify(quiz); setEditing(quiz); setError(''); setInfo(''); }

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const [pw, setPw] = useState('');
  const [needAuth, setNeedAuth] = useState(false);
  const [pwInput, setPwInput] = useState('');
  const [pwError, setPwError] = useState('');

  const hdrs = (p) => (p ? { 'x-admin-password': p } : {});

  async function loadList(p = pw) {
    const r = await fetch('/api/quizzes', { headers: hdrs(p) });
    const d = await r.json();
    if ([401, 429, 503].includes(r.status)) {
      setNeedAuth(true); setList([]);
      if (p || r.status !== 401) setPwError(d.error); // no error before the first try
      return false;
    }
    setNeedAuth(false); setList(d.quizzes || []); setStale(!!d.stale);
    return true;
  }
  useEffect(() => {
    let saved = '';
    try { saved = sessionStorage.getItem('mq_admin_pw') || ''; } catch (e) {}
    if (saved) setPw(saved);
    loadList(saved);
  }, []);

  async function tryLogin() {
    setPwError('');
    const ok = await loadList(pwInput);
    if (ok) { setPw(pwInput); try { sessionStorage.setItem('mq_admin_pw', pwInput); } catch (e) {} }
  }

  function logout() {
    if (!mayLeave()) return;
    try { sessionStorage.removeItem('mq_admin_pw'); } catch (e) {}
    setPw(''); setPwInput(''); setPwError(''); setEditing(null); setList([]); setError(''); setInfo(''); setNeedAuth(true);
  }

  // ---- backup: a file with all custom quizzes ----
  function downloadBackup() {
    const quizzes = list.filter((q) => q.custom).map(({ custom, bundled, ...q }) => q);
    const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'mild-quiz', quizzes }, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `mild-quiz-${new Date().toLocaleDateString('sv-SE')}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setError(''); setInfo(`Säkerhetskopian innehåller ${quizzes.length} quiz.`);
  }
  async function restoreBackup(file) {
    if (!file) return;
    setError(''); setInfo('');
    let quizzes;
    try { quizzes = JSON.parse(await file.text()).quizzes; } catch (e) {}
    if (!Array.isArray(quizzes)) { setError('Filen är inte en säkerhetskopia från Mild Quiz.'); return; }
    let added = 0, kept = 0; const failed = [];
    setSaving(true);
    for (const q of quizzes) {
      try {
        const r = await fetch('/api/quizzes', { method: 'POST', headers: { 'Content-Type': 'application/json', ...hdrs(pw) }, body: JSON.stringify({ ...q, version: undefined, restore: true }) });
        const d = await r.json();
        if (d.error) failed.push(`${q.title}: ${d.error}`);
        else if (d.skipped) kept++;
        else added++;
      } catch (e) { failed.push(`${q.title}: servern svarar inte`); }
    }
    setSaving(false);
    setInfo(`${added} quiz lästes in. ${kept} fanns redan och ändrades inte.`);
    if (failed.length) setError(`Kunde inte läsas in: ${failed.join('; ')}`);
    loadList();
  }

  async function editQuiz(id) {
    const r = await fetch('/api/quizzes/' + id, { headers: hdrs(pw) }); const d = await r.json();
    if (!d.quiz) { setError(d.error || 'Quizet kunde inte öppnas'); return; }
    const q = d.quiz;
    open({
      version: d.version, id: q.id, title: q.title || '', description: q.description || '',
      questions: (q.questions || []).map((x) => ({
        type: x.type || 'single',
        text: x.text || '',
        choices: (x.type === 'truefalse' || x.type === 'closest') ? ['', '', '', ''] : (x.choices || ['', '', '', '']).concat(['', '', '', '']).slice(0, 4),
        correct: x.correct,
        area: x.area || 'world', lat: x.lat ?? '', lon: x.lon ?? '', place: x.place || '', facts: x.facts || ['', '', '', ''],
        answer: x.answer ?? '', min: x.min ?? 0, max: x.max ?? 100, unit: x.unit || '',
        timeLimit: x.timeLimit || 20,
        image: x.image || '', video: x.video || '', double: !!x.double,
      })),
    });
  }

  function newQuiz() { open(blankQuiz()); }

  async function del(id, title, bundled) {
    if (!confirm(bundled ? `Ta bort dina ändringar i "${title}" och gå tillbaka till originalet?` : `Radera quizet "${title}"?`)) return;
    setError(''); setInfo('');
    try {
      const r = await fetch('/api/quizzes/' + id, { method: 'DELETE', headers: hdrs(pw) });
      const d = await r.json();
      if (d.error) { setError(d.error); return; }
    } catch (e) { setError('Quizet kunde inte raderas. Servern svarar inte. Försök igen om en stund.'); return; }
    loadList();
  }

  async function save(overwrite) {
    setSaving(true); setError('');
    const payload = {
      id: editing.id, version: overwrite ? undefined : editing.version, title: editing.title, description: editing.description,
      questions: editing.questions.map((q) => {
        const out = { type: q.type, text: q.text, timeLimit: nr(q.timeLimit) ?? 20, double: q.double };
        if (q.image) out.image = q.image;
        if (q.video) out.video = q.video;
        if (q.type === 'closest') { out.answer = nr(q.answer); out.min = nr(q.min); out.max = nr(q.max); if (q.unit) out.unit = q.unit; }
        else if (q.type === 'map') { out.area = q.area; out.lat = nr(q.lat); out.lon = nr(q.lon); out.place = q.place; }
        else if (q.type === 'order') { out.choices = q.choices; out.facts = q.facts; }
        else if (q.type === 'truefalse') { out.correct = q.correct === 1 ? 1 : 0; }
        else { out.choices = q.choices; out.correct = q.correct; }
        return out;
      }),
    };
    try {
      const r = await fetch('/api/quizzes', { method: 'POST', headers: { 'Content-Type': 'application/json', ...hdrs(pw) }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (d.conflict) {
        if (confirm('Någon annan har ändrat quizet sedan du öppnade det. Vill du skriva över deras ändringar med dina?')) return save(true);
        setError('Inget är sparat. Öppna quizet i en ny flik för att se den andra versionen.');
        return;
      }
      if (d.error) { setError(d.error); return; }
    } catch (e) {
      setError('Quizet kunde inte sparas. Servern svarar inte. Lämna sidan öppen och försök igen om en stund.');
      return;
    } finally { setSaving(false); }
    setEditing(null); loadList();
  }

  // ---- question editing helpers ----
  const setQ = (i, patch) => setEditing((e) => ({ ...e, questions: e.questions.map((q, idx) => idx === i ? { ...q, ...patch } : q) }));
  const setChoice = (i, ci, val) => setEditing((e) => ({ ...e, questions: e.questions.map((q, idx) => idx === i ? { ...q, choices: q.choices.map((c, k) => k === ci ? val : c) } : q) }));
  function changeType(i, type) {
    setEditing((e) => ({ ...e, questions: e.questions.map((q, idx) => {
      if (idx !== i) return q;
      let correct = q.correct;
      if (type === 'multi') correct = Array.isArray(q.correct) ? q.correct : [typeof q.correct === 'number' ? q.correct : 0];
      else if (type === 'truefalse') correct = Array.isArray(q.correct) ? 0 : (q.correct === 1 ? 1 : 0);
      else correct = Array.isArray(q.correct) ? (q.correct[0] ?? 0) : (typeof q.correct === 'number' ? q.correct : 0);
      return { ...q, type, correct };
    }) }));
  }
  const toggleMulti = (i, ci) => setEditing((e) => ({ ...e, questions: e.questions.map((q, idx) => {
    if (idx !== i) return q;
    const arr = Array.isArray(q.correct) ? q.correct : [];
    return { ...q, correct: arr.includes(ci) ? arr.filter((x) => x !== ci) : [...arr, ci] };
  }) }));
  async function setImageFile(i, file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Filen är inte en bild'); return; }
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const MAX = 1024;
          let { width, height } = img;
          if (width > MAX || height > MAX) { const s = Math.min(MAX / width, MAX / height); width = Math.round(width * s); height = Math.round(height * s); }
          const canvas = document.createElement('canvas');
          canvas.width = width; canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    if (dataUrl) { setError(''); setQ(i, { image: dataUrl }); }
    else setError('Kunde inte läsa bilden');
  }

  const addQ = () => setEditing((e) => ({ ...e, questions: [...e.questions, blankQuestion()] }));
  const removeQ = (i) => setEditing((e) => ({ ...e, questions: e.questions.filter((_, idx) => idx !== i) }));
  const moveQ = (i, dir) => setEditing((e) => {
    const qs = [...e.questions]; const j = i + dir;
    if (j < 0 || j >= qs.length) return e;
    [qs[i], qs[j]] = [qs[j], qs[i]]; return { ...e, questions: qs };
  });

  return (
    <div style={{ minHeight: '100vh', background: '#E9E7E0', color: '#161616' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '14px 22px', background: '#101010', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: '#fff', fontWeight: 900, fontSize: 18 }}>Mild Quiz</span>
          <span style={{ ...label, color: '#00FFD1' }}>Admin · quizhanterare</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {pw && !needAuth && <button onClick={logout} style={{ ...ghost, padding: '8px 14px', fontSize: 13 }}>Logga ut</button>}
          <a href="/host" target="mild-host" style={{ ...ghost, textDecoration: 'none', padding: '8px 14px', fontSize: 13 }}>← Till värdskärmen</a>
        </div>
      </header>

      <main style={{ maxWidth: 880, margin: '0 auto', padding: '28px 20px 60px' }}>
        {needAuth && (
          <div style={{ maxWidth: 400, margin: '60px auto 0', background: '#fff', borderRadius: 16, padding: 26, border: '1px solid rgba(0,0,0,.06)', textAlign: 'center' }}>
            <div style={{ fontSize: 34, marginBottom: 8 }}>🔒</div>
            <h1 style={{ fontSize: 20, fontWeight: 900, margin: '0 0 6px' }}>Admin är låst</h1>
            <p style={{ fontSize: 14, color: '#6E6C63', margin: '0 0 16px' }}>Ange lösenordet för att hantera quiz.</p>
            <input type="password" autoFocus value={pwInput} onChange={(e) => setPwInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && tryLogin()}
              style={{ ...input, textAlign: 'center', marginBottom: 10 }} placeholder="Lösenord" />
            {pwError && <div style={{ background: '#FDE7E7', color: '#C62828', borderRadius: 10, padding: '8px 12px', marginBottom: 10, fontSize: 13 }}>{pwError}</div>}
            <button style={{ ...teal, width: '100%' }} onClick={tryLogin}>Lås upp →</button>
          </div>
        )}
        {!needAuth && !editing && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <h1 style={{ fontSize: 26, fontWeight: 900, margin: 0 }}>Dina quiz ({list.length})</h1>
              <button style={teal} onClick={newQuiz}>+ Nytt quiz</button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
              <button style={{ ...ghost, padding: '8px 14px', fontSize: 13, opacity: stale ? .5 : 1 }} disabled={stale} onClick={downloadBackup}>Ladda ner säkerhetskopia</button>
              <label style={{ ...ghost, padding: '8px 14px', fontSize: 13, display: 'inline-flex', opacity: saving ? .5 : 1 }}>
                {saving ? 'Läser in…' : 'Läs in säkerhetskopia'}
                <input type="file" accept=".json,application/json" disabled={saving} style={{ display: 'none' }} onChange={(e) => { restoreBackup(e.target.files[0]); e.target.value = ''; }} />
              </label>
            </div>
            {stale && <div role="alert" style={{ background: '#FFF3DC', color: '#7A4B00', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 14 }}>Databasen svarar inte, så dina egna quiz kan saknas i listan. De är inte raderade. Ladda om sidan om en stund.</div>}
            {info && <div role="status" style={{ background: '#DFF5F0', color: '#00594D', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 14 }}>{info}</div>}
            {error && <div style={{ background: '#FDE7E7', color: '#C62828', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 14 }}>{error}</div>}
            <div style={{ display: 'grid', gap: 10 }}>
              {list.map((q) => (
                <div key={q.id} style={{ background: '#fff', borderRadius: 14, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, border: '1px solid rgba(0,0,0,.06)' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{q.title}</div>
                    <div style={{ ...label, marginTop: 2 }}>{(q.questions || []).length} frågor · {q.id}{q.bundled ? (q.custom ? ' · medföljer, ändrat' : ' · medföljer') : ''}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button style={{ ...ghost, padding: '8px 14px', fontSize: 13 }} onClick={() => editQuiz(q.id)}>Redigera</button>
                    {q.custom && <button style={{ ...ghost, padding: '8px 14px', fontSize: 13, color: '#C62828' }} onClick={() => del(q.id, q.title, q.bundled)}>{q.bundled ? 'Återställ' : 'Radera'}</button>}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {!needAuth && editing && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h1 style={{ fontSize: 24, fontWeight: 900, margin: 0 }}>{editing.id ? 'Redigera quiz' : 'Nytt quiz'}</h1>
              <div style={{ display: 'flex', gap: 8 }}>
                <button style={ghost} onClick={() => { if (mayLeave()) { setEditing(null); setError(''); } }}>Avbryt</button>
                <button style={{ ...teal, opacity: saving ? .6 : 1 }} disabled={saving} onClick={() => save()}>{saving ? 'Sparar…' : 'Spara quiz'}</button>
              </div>
            </div>

            {error && <div style={{ background: '#FDE7E7', color: '#C62828', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 14 }}>{error}</div>}

            <div style={{ background: '#fff', borderRadius: 14, padding: 18, marginBottom: 16, border: '1px solid rgba(0,0,0,.06)' }}>
              <div style={{ display: 'grid', gap: 12 }}>
                <div>
                  <div style={label}>Titel</div>
                  <input style={input} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="t.ex. Filmklassiker" />
                </div>
                <div>
                  <div style={label}>Beskrivning (valfritt)</div>
                  <input style={input} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} placeholder="Kort text som visas i listan" />
                </div>
              </div>
            </div>

            {editing.questions.map((q, i) => (
              <div key={i} style={{ background: '#fff', borderRadius: 14, padding: 18, marginBottom: 12, border: '1px solid rgba(0,0,0,.06)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ ...label, color: '#00A58F' }}>Fråga {i + 1}</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button style={{ ...ghost, padding: '4px 10px', fontSize: 13 }} onClick={() => moveQ(i, -1)}>↑</button>
                    <button style={{ ...ghost, padding: '4px 10px', fontSize: 13 }} onClick={() => moveQ(i, 1)}>↓</button>
                    <button style={{ ...ghost, padding: '4px 10px', fontSize: 13, color: '#C62828' }} onClick={() => removeQ(i)}>Ta bort</button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                  <select value={q.type} onChange={(e) => changeType(i, e.target.value)} style={{ ...input, width: 'auto' }}>
                    <option value="single">Ett rätt svar</option>
                    <option value="truefalse">Sant / Falskt</option>
                    <option value="multi">Flera rätta</option>
                    <option value="closest">Närmast vinner (siffra)</option>
                    <option value="map">Pin på karta</option>
                    <option value="order">Rätt ordning</option>
                    <option value="blur">Suddig bild</option>
                  </select>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                    <span style={label}>Tid (s)</span>
                    <input type="number" min="5" max="300" value={q.timeLimit} onChange={(e) => setQ(i, { timeLimit: e.target.value })} style={{ ...input, width: 80 }} />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
                    <input type="checkbox" checked={q.double} onChange={(e) => setQ(i, { double: e.target.checked })} /> Dubbla poäng
                  </label>
                </div>

                <input style={{ ...input, marginBottom: 10, fontWeight: 600 }} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} placeholder="Skriv frågan här…" />

                {q.type === 'map' ? (
                  <MapEditor q={q} set={(patch) => setQ(i, patch)} />
                ) : q.type === 'order' ? (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <div style={{ fontSize: 13, color: '#6E6C63' }}>Skriv sakerna i rätt ordning, den första överst. Spelarna får dem blandade. Årtalet eller siffran till höger är valfri och visas med svaret.</div>
                    {q.choices.map((c, ci) => (
                      <div key={ci} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ ...label, width: 16, fontSize: 14 }}>{ci + 1}</span>
                        <input style={{ ...input, flex: 3 }} value={c} onChange={(e) => setChoice(i, ci, e.target.value)} placeholder={ci === 0 ? 'Först' : ci === 3 ? 'Sist' : `Nummer ${ci + 1}`} />
                        <input style={{ ...input, flex: 1, minWidth: 80 }} value={q.facts[ci]} onChange={(e) => setQ(i, { facts: q.facts.map((f, k) => (k === ci ? e.target.value : f)) })} aria-label={`Årtal eller siffra för nummer ${ci + 1}`} placeholder="t.ex. 1969" />
                      </div>
                    ))}
                  </div>
                ) : q.type === 'closest' ? (
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <label style={{ flex: '1 1 120px' }}>
                      <div style={label}>Rätt svar</div>
                      <input type="number" style={input} value={q.answer} onChange={(e) => setQ(i, { answer: e.target.value })} placeholder="t.ex. 1969" />
                    </label>
                    <label style={{ flex: '1 1 90px' }}>
                      <div style={label}>Min</div>
                      <input type="number" style={input} value={q.min} onChange={(e) => setQ(i, { min: e.target.value })} />
                    </label>
                    <label style={{ flex: '1 1 90px' }}>
                      <div style={label}>Max</div>
                      <input type="number" style={input} value={q.max} onChange={(e) => setQ(i, { max: e.target.value })} />
                    </label>
                    <label style={{ flex: '1 1 110px' }}>
                      <div style={label}>Enhet (valfritt)</div>
                      <input style={input} value={q.unit} onChange={(e) => setQ(i, { unit: e.target.value })} placeholder="år, km, kg…" />
                    </label>
                    <div style={{ flexBasis: '100%', fontSize: 12, color: '#9A988E' }}>
                      Spelarna gissar med ett reglage mellan min och max. Närmast vinner; alla får poäng efter hur nära de kom.
                    </div>
                  </div>
                ) : q.type === 'truefalse' ? (
                  <div style={{ display: 'flex', gap: 10 }}>
                    {['Sant', 'Falskt'].map((lbl, ci) => (
                      <label key={ci} style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, color: '#fff', fontWeight: 700, cursor: 'pointer', background: ci === 0 ? '#00BFA5' : '#EF5350', opacity: q.correct === ci ? 1 : .55 }}>
                        <input type="radio" name={`c${i}`} checked={q.correct === ci} onChange={() => setQ(i, { correct: ci })} /> {lbl}
                      </label>
                    ))}
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: 8 }}>
                    {q.choices.map((c, ci) => {
                      const checked = q.type === 'multi' ? (Array.isArray(q.correct) && q.correct.includes(ci)) : q.correct === ci;
                      return (
                        <div key={ci} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ width: 16, height: 16, borderRadius: 4, background: SHAPE_COLORS[ci], flex: 'none' }} />
                          <input style={{ ...input, flex: 1 }} value={c} onChange={(e) => setChoice(i, ci, e.target.value)} placeholder={`Alternativ ${ci + 1}`} />
                          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: checked ? '#00A58F' : '#9A988E', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {q.type === 'multi'
                              ? <input type="checkbox" checked={checked} onChange={() => toggleMulti(i, ci)} />
                              : <input type="radio" name={`c${i}`} checked={checked} onChange={() => setQ(i, { correct: ci })} />}
                            rätt
                          </label>
                        </div>
                      );
                    })}
                  </div>
                )}

                <details style={{ marginTop: 10 }} open={!!q.image || !!q.video || q.type === 'blur'}>
                  <summary style={{ ...label, cursor: 'pointer' }}>{q.type === 'blur' ? 'Bilden som ska vara suddig (krävs)' : 'Bild/video (valfritt)'}</summary>
                  <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <label style={{ ...ghost, padding: '8px 14px', fontSize: 13, cursor: 'pointer', display: 'inline-flex' }}>
                        Ladda upp bild
                        <input type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { setImageFile(i, e.target.files[0]); e.target.value = ''; }} />
                      </label>
                      {q.image && <button style={{ ...ghost, padding: '8px 14px', fontSize: 13, color: '#C62828' }} onClick={() => setQ(i, { image: '' })}>Ta bort bild</button>}
                      <span style={{ ...label, textTransform: 'none', letterSpacing: 0 }}>eller klistra in en direktlänk nedan</span>
                    </div>
                    {q.image && (
                      <img src={q.image} alt="" style={{ maxHeight: 150, maxWidth: '100%', borderRadius: 10, objectFit: 'cover', border: '1px solid rgba(0,0,0,.1)' }}
                        onError={(e) => { e.currentTarget.style.display = 'none'; }} onLoad={(e) => { e.currentTarget.style.display = 'block'; }} />
                    )}
                    <input style={input} value={q.image && q.image.startsWith('data:') ? '' : q.image} disabled={!!(q.image && q.image.startsWith('data:'))} onChange={(e) => setQ(i, { image: e.target.value })} placeholder="Bild-URL (https://… .jpg/.png)" />
                    <input style={input} value={q.video} onChange={(e) => setQ(i, { video: e.target.value })} placeholder="Video-URL (mp4, https://…)" />
                    {q.video.trim() && <VideoCheck url={q.video.trim()} />}
                  </div>
                </details>
              </div>
            ))}

            <button style={{ ...ghost, width: '100%', padding: 14 }} onClick={addQ}>+ Lägg till fråga</button>
          </>
        )}
      </main>
    </div>
  );
}

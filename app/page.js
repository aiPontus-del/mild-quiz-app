'use client';
import { useEffect, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { getSocket } from '@/lib/socketClient';
import { Sound } from '@/lib/sound';
import { loadMap } from '@/components/WorldMap';
import { PlayerJoin, PlayerWaiting, PlayerPreview, PlayerAnswer, PlayerFeedback } from '@/components/Player';

function PlayerInner() {
  const search = useSearchParams();
  const initialPin = search.get('pin') || '';
  const [phase, setPhase] = useState('join');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [error, setError] = useState('');
  const [waitsFor, setWaitsFor] = useState(null); // joined late: 'question' or 'game'
  const [again, setAgain] = useState({ pin: '', name: '' }); // filled in when you have to join again
  const [q, setQ] = useState({ qIndex: 0, total: 0, endsAt: 0, timeLimit: 20, type: 'single', choices: [], double: false });
  const [timeLeft, setTimeLeft] = useState(0);
  const [locked, setLocked] = useState(false);   // the server has the answer
  const [sending, setSending] = useState(false); // sent, not confirmed yet
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState({ correct: false, points: 0, bonus: 0, streak: 0, double: false, score: 0, rank: 1 });
  const tick = useRef(null);
  const session = useRef(null);
  const pending = useRef(null); // { key, answer } until the server confirms it

  function saveSession(sess) { session.current = sess; try { localStorage.setItem('mq_player', JSON.stringify(sess)); } catch (e) {} }
  function joinAgain(message) {
    const { pin, name: nm } = session.current || {};
    setAgain({ pin: pin || '', name: nm || '' });
    clearSession(); clearAnswer(); setPaused(false); setWaitsFor(null); setError(message); setPhase('join');
  }
  function clearSession() { session.current = null; try { localStorage.removeItem('mq_player'); } catch (e) {} }

  function clearAnswer() { pending.current = null; setSending(false); setLocked(false); }
  function sendPending() {
    const mine = pending.current;
    const s = getSocket();
    if (!mine || !s.connected) return; // sent again after the reconnect
    s.timeout(4000).emit('player:answer', mine, (err, res) => {
      if (pending.current !== mine) return;
      // No reply: the connection is probably dead even though the phone hasn't
      // noticed. Drop it, so that we reconnect and send the answer again.
      if (err) { if (s.connected && s.io.engine) s.io.engine.close(); return; }
      if (res && res.ok) { pending.current = null; setSending(false); setLocked(true); }
      else clearAnswer();
    });
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try { const raw = localStorage.getItem('mq_player'); if (raw) session.current = JSON.parse(raw); } catch (e) {}
    }
    const s = getSocket();
    const onConnect = () => {
      const sess = session.current;
      if (sess && sess.token) {
        s.emit('player:rejoin', { pin: sess.pin, token: sess.token }, (res) => {
          if (res && res.ok) { setLocked(false); setName(res.name); setAvatar(res.avatar || null); setError(''); setWaitsFor(res.waitsFor || null); setPaused(false); setPhase('waiting'); }
          else if (res && res.joinAgain) joinAgain(res.error);
          else { clearSession(); setPhase('join'); }
        });
      }
    };
    if (s.connected) onConnect(); else s.on('connect', onConnect);

    s.on('game:countdown', () => { setWaitsFor(null); setPaused(false); setPhase('waiting'); });
    s.on('game:preview', (data) => { if (data.type === 'map') loadMap().catch(() => {}); setWaitsFor(null); setQ(data); clearAnswer(); setPaused(false); setPhase('preview'); });
    s.on('game:question', (data) => {
      setQ(data); setPaused(false); setPhase('question');
      if (pending.current && pending.current.key === data.key) sendPending();
      else if (pending.current) clearAnswer();
    });
    s.on('you:locked', () => { pending.current = null; setSending(false); setLocked(true); });
    s.on('game:paused', () => setPaused(true));
    s.on('game:resumed', (d) => { if (d.endsAt) setQ((prev) => ({ ...prev, endsAt: d.endsAt })); setPaused(false); });
    s.on('you:result', (r) => { clearAnswer(); setResult(r); setPaused(false); setPhase('results'); (r.correct ? Sound.correct() : Sound.wrong()); });
    s.on('game:over', () => { setPaused(false); setPhase('over'); });
    s.on('room:reset', () => { setWaitsFor(null); clearAnswer(); setPaused(false); setPhase('waiting'); });
    s.on('room:cleared', () => joinAgain('Spelet nollställdes. Gå med igen.'));
    s.on('you:removed', () => { clearSession(); clearAnswer(); setPaused(false); setWaitsFor(null); setError('Värden tog bort dig från spelet'); setPhase('join'); });
    s.on('host:left', () => { clearSession(); setError('Värden avslutade spelet'); setPhase('join'); });
    return () => { s.off('connect', onConnect); ['game:countdown', 'game:preview', 'game:question', 'you:locked', 'game:paused', 'game:resumed', 'you:result', 'game:over', 'room:reset', 'room:cleared', 'you:removed', 'host:left'].forEach((e) => s.off(e)); };
  }, []);

  useEffect(() => {
    if (phase !== 'question' || paused) { clearInterval(tick.current); return; }
    const update = () => setTimeLeft(Math.max(0, Math.ceil((q.endsAt - Date.now()) / 1000)));
    update();
    tick.current = setInterval(update, 250);
    return () => clearInterval(tick.current);
  }, [phase, q.endsAt, paused]);

  function join(pin, nm, av) {
    getSocket().emit('player:join', { pin, name: nm, avatar: av || null }, (res) => {
      if (res && res.error) { setError(res.error); return; }
      setError(''); setName(res.name); setAvatar(res.avatar || null); clearAnswer(); setPaused(false); setWaitsFor(res.waitsFor || null); setPhase('waiting'); Sound.tick();
      saveSession({ pin: String(pin).trim(), token: res.token, name: res.name });
    });
  }

  function submit(answer) {
    if (locked || sending || paused) return;
    pending.current = { key: q.key, answer };
    setSending(true); Sound.tick();
    sendPending();
  }

  if (phase === 'join') return <Center><PlayerJoin onJoin={join} error={error} initialPin={again.pin || initialPin} initialName={again.name} /></Center>;
  if (paused && (phase === 'waiting' || phase === 'preview')) return <Center><PlayerWaiting name={name} avatar={avatar} title="Pausad" subtitle={waitsFor === 'question' ? 'Spelet fortsätter snart. Du är med från nästa fråga.' : 'Spelet fortsätter snart.'} /></Center>;
  const late = waitsFor === 'game' ? 'Spelet är snart slut. Du är med i nästa omgång.' : waitsFor ? 'Du är med från nästa fråga. Titta på storbilden så länge.' : null;
  if (phase === 'waiting') return <Center><PlayerWaiting name={name} avatar={avatar} subtitle={late} /></Center>;
  if (phase === 'preview') return <Center><PlayerPreview qIndex={q.qIndex} total={q.total} double={q.double} /></Center>;
  if (phase === 'question') return <Center><PlayerAnswer qKey={q.key} qLabel={`Fråga ${q.qIndex + 1} · ${name}`} timeLeft={timeLeft} locked={locked} sending={sending} paused={paused} type={q.type} choiceCount={(q.choices || []).length} choices={q.choices} min={q.min} max={q.max} unit={q.unit} area={q.area} double={q.double} onSubmit={submit} /></Center>;
  if (phase === 'results') return <Center><PlayerFeedback correct={result.correct} points={result.points} bonus={result.bonus} streak={result.streak} double={result.double} score={result.score} rank={result.rank} guess={result.guess} answer={result.answer} dist={result.dist} unit={result.unit} type={result.type} place={result.place} /></Center>;
  if (phase === 'over') return <Center><PlayerWaiting name={name} avatar={avatar} title="Spelet är slut" subtitle={waitsFor ? 'Du är med i nästa omgång.' : 'Tack för att du spelade! Kolla storbilden för vinnaren.'} /></Center>;
  return null;
}

export default function PlayerPage() {
  return <Suspense fallback={null}><PlayerInner /></Suspense>;
}

function Center({ children }) {
  return <main className="qz-player">{children}</main>;
}

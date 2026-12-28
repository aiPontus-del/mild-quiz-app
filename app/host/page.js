'use client';
import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { getSocket } from '@/lib/socketClient';
import { Sound } from '@/lib/sound';
import { loadMap } from '@/components/WorldMap';
import { HostLobby, HostCountdown, HostPreview, HostQuestion, HostResults, HostWinner } from '@/components/Host';

const iconBtn = { border: '1px solid rgba(0,0,0,.12)', background: '#fff', borderRadius: 999, width: 42, height: 42, fontSize: 18, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' };

function ControlsMenu({ paused, onPause, onUnpause, onSkip, onReveal, onEnd }) {
  const [open, setOpen] = useState(false);
  const item = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', border: 'none', background: 'transparent', padding: '10px 12px', fontSize: 14, fontWeight: 600, cursor: 'pointer', borderRadius: 9, fontFamily: 'inherit', color: '#161616' };
  const act = (fn) => { setOpen(false); fn(); };
  return (
    <div style={{ position: 'relative' }}>
      <button onClick={() => setOpen((o) => !o)} aria-label="Värdkontroller" title="Värdkontroller" style={{ ...iconBtn, background: open ? '#161616' : '#fff', color: open ? '#fff' : '#161616' }}>⋯</button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 25 }} />
          <div style={{ position: 'absolute', right: 0, top: 50, zIndex: 26, background: '#fff', borderRadius: 14, boxShadow: '0 18px 50px -20px rgba(0,0,0,.45)', border: '1px solid rgba(0,0,0,.08)', padding: 6, minWidth: 210 }}>
            <button style={item} onClick={() => act(paused ? onUnpause : onPause)}>{paused ? '▶ Återuppta' : '⏸ Pausa'}</button>
            <button style={item} onClick={() => act(onReveal)}>➡ Visa svar</button>
            <button style={item} onClick={() => act(onSkip)}>⏭ Hoppa över</button>
            <div style={{ height: 1, background: 'rgba(0,0,0,.08)', margin: '4px 6px' }} />
            <button style={{ ...item, color: '#C62828' }} onClick={() => act(onEnd)}>⏹ Avsluta spelet</button>
          </div>
        </>
      )}
    </div>
  );
}

export default function HostPage() {
  const [pin, setPin] = useState('······');
  const [qr, setQr] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [quiz, setQuiz] = useState({ id: '', title: '' });
  const [players, setPlayers] = useState([]);
  const [photos, setPhotos] = useState({}); // player id -> selfie, sent once per player
  const [notice, setNotice] = useState('');
  const [phase, setPhase] = useState('lobby');
  const [count, setCount] = useState(3);
  const [q, setQ] = useState({ qIndex: 0, total: 0, text: '', choices: [], type: 'single', timeLimit: 20, endsAt: 0, image: null, video: null, double: false });
  const [timeLeft, setTimeLeft] = useState(0);
  const [answered, setAnswered] = useState({ count: 0, total: 0 });
  const [results, setResults] = useState({ correct: 0, type: 'single', choices: [], distribution: [0, 0, 0, 0], leaderboard: [], isLast: false, double: false });
  const [podium, setPodium] = useState([]);
  const [joinUrl, setJoinUrl] = useState('…');
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [isFs, setIsFs] = useState(false);
  const [moved, setMoved] = useState(false); // the game is shown in another tab
  const tick = useRef(null);
  const sessionRef = useRef(null); // { pin, token }
  const mutedRef = useRef(false);
  const movedRef = useRef(false);
  const pc = useRef(0); pc.current = players.length;

  function makeQr(p) {
    if (typeof window === 'undefined') return;
    QRCode.toDataURL(`${window.location.origin}/?pin=${p}`, { margin: 1, width: 220 }).then(setQr).catch(() => {});
  }
  function setMovedTo(m) {
    movedRef.current = m; setMoved(m);
    Sound.setMuted(m || mutedRef.current); // no double music
  }
  // standby: only take the game if no other tab is showing it
  function resume(standby) {
    const { pin: p, token } = sessionRef.current;
    getSocket().emit('host:resume', { pin: p, token, standby }, (res) => {
      if (res && res.standby) return;
      setMovedTo(false);
      if (res && res.ok) { if (res.phase === 'lobby') setPhase('lobby'); applyMeta(res); }
      else getSocket().emit('host:create', {}, (r) => { if (r && r.ok) { setPhase('lobby'); setPlayers([]); applyMeta(r); } });
    });
  }
  function applyMeta(res) {
    setPin(res.pin); setQuizzes(res.quizzes); setQuiz(res.quiz); makeQr(res.pin);
    if (res.token) sessionRef.current = { pin: res.pin, token: res.token };
    else if (sessionRef.current) sessionRef.current = { ...sessionRef.current, pin: res.pin };
    try { localStorage.setItem('mq_host', JSON.stringify(sessionRef.current)); } catch (e) {}
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setJoinUrl(window.location.host);
      try {
        const raw = localStorage.getItem('mq_host');
        if (raw && raw.startsWith('{')) sessionRef.current = JSON.parse(raw);
      } catch (e) {}
    }
    const startOnce = () => { if (!mutedRef.current) Sound.startMusic(); window.removeEventListener('pointerdown', startOnce); };
    window.addEventListener('pointerdown', startOnce);
    const onFs = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);

    const s = getSocket();
    const onConnect = () => {
      if (sessionRef.current && sessionRef.current.token) {
        resume(movedRef.current);
      } else {
        s.emit('host:create', {}, (r) => r && r.ok && applyMeta(r));
      }
    };
    if (s.connected) onConnect(); else s.on('connect', onConnect);

    // keep-alive: ping the server while the host screen is open so the free
    // Render instance doesn't spin down mid-game (it sleeps after ~15 min idle)
    const keepAlive = setInterval(() => { fetch('/api/ping').catch(() => {}); }, 5 * 60 * 1000);

    // quizzes are edited in another tab: refresh the list when the host comes back
    window.name = 'mild-host'; // "Till värdskärmen" in /admin returns to this tab
    const onVisible = () => {
      if (document.visibilityState === 'visible' && s.connected && !movedRef.current) s.emit('host:quizzes', (r) => r && setQuizzes(r.quizzes));
    };
    document.addEventListener('visibilitychange', onVisible);

    s.on('host:moved', () => setMovedTo(true));
    s.on('host:available', () => resume(true));
    s.on('room:players', (d) => setPlayers(d.players));
    s.on('room:photos', (d) => setPhotos((prev) => ({ ...prev, ...d })));
    s.on('host:quizMissing', (d) => {
      setQuizzes(d.quizzes); setQuiz({ id: '', title: '' });
      setNotice(`Quizet "${d.title}" finns inte längre. Välj ett annat.`);
    });
    s.on('room:quiz', (qz) => { setQuiz(qz); setNotice(''); });
    s.on('room:reset', () => { setPaused(false); setPhase('lobby'); });
    s.on('game:countdown', (d) => { setCount(d.n); setPaused(false); setPhase('countdown'); Sound.tick(); });
    s.on('game:preview', (data) => { if (data.type === 'map') loadMap().catch(() => {}); setQ(data); setPaused(false); setPhase('preview'); Sound.go(); });
    s.on('game:question', (data) => { setQ(data); setPaused(false); setAnswered({ count: 0, total: pc.current }); setPhase('question'); });
    s.on('game:answered', (a) => setAnswered(a));
    s.on('game:paused', () => setPaused(true));
    s.on('game:resumed', (d) => { if (d.endsAt) setQ((prev) => ({ ...prev, endsAt: d.endsAt })); setPaused(false); });
    s.on('game:results', (r) => { if (r.question) setQ(r.question); setResults(r); setPaused(false); setPhase('results'); });
    s.on('game:over', (d) => { setPodium(d.podium); setPaused(false); setPhase('winner'); Sound.win(); });

    return () => { clearInterval(keepAlive); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('pointerdown', startOnce); document.removeEventListener('fullscreenchange', onFs); s.off('connect', onConnect); ['host:moved', 'host:available', 'room:photos', 'host:quizMissing', 'room:players', 'room:quiz', 'room:reset', 'game:countdown', 'game:preview', 'game:question', 'game:answered', 'game:paused', 'game:resumed', 'game:results', 'game:over'].forEach((e) => s.off(e)); };
  }, []);

  useEffect(() => {
    if (phase !== 'question' || paused) { clearInterval(tick.current); return; }
    const update = () => setTimeLeft(Math.max(0, Math.ceil((q.endsAt - Date.now()) / 1000)));
    update();
    tick.current = setInterval(update, 250);
    return () => clearInterval(tick.current);
  }, [phase, q.endsAt, paused]);

  const withPhotos = (list) => (list || []).map((p) => (photos[p.id] ? { ...p, avatar: photos[p.id] } : p));
  const s = () => getSocket();
  const pickQuiz = (id) => s().emit('host:setQuiz', { quizId: id });
  const start = () => s().emit('host:start');
  const reveal = () => s().emit('host:reveal');
  const next = () => s().emit('host:next');
  const restart = () => s().emit('host:restart');
  const pause = () => s().emit('host:pause');
  const unpause = () => s().emit('host:unpause');
  const skip = () => s().emit('host:skip');
  const endGame = () => { if (confirm('Avsluta spelet och visa vinnaren nu?')) s().emit('host:end'); };
  const resetGame = () => { if (confirm('Nollställa? Alla spelare måste gå med på nytt.')) s().emit('host:reset'); };
  const toggleMute = () => { const m = !muted; setMuted(m); mutedRef.current = m; Sound.setMuted(m); if (!m) Sound.startMusic(); };
  const toggleFs = () => { if (typeof document === 'undefined') return; if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); };

  const resultsQuestion = { text: q.text, type: results.type, choices: (results.choices && results.choices.length) ? results.choices : (q.choices || []), correct: results.correct, double: results.double, min: q.min, max: q.max, image: q.image, facts: results.facts, area: results.area, place: results.place };
  const inGame = phase === 'question' || phase === 'preview' || phase === 'countdown';

  if (moved) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 36, textAlign: 'center' }}>
        <h1 style={{ fontSize: 34, fontWeight: 900, margin: 0 }}>Spelet visas i en annan flik</h1>
        <p style={{ fontSize: 18, color: '#6E6C63', margin: 0 }}>Stänger du den andra fliken fortsätter spelet här.</p>
        <button onClick={() => resume(false)} style={{ border: 'none', cursor: 'pointer', background: 'linear-gradient(180deg,#00C9AC,#00A58F)', color: '#04211c', borderRadius: 16, padding: '16px 26px', fontSize: 18, fontWeight: 800, marginTop: 8 }}>Visa spelet här</button>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 36, position: 'relative', background: 'radial-gradient(1000px 680px at 10% 4%, rgba(0,201,172,.20), transparent 58%), radial-gradient(900px 620px at 92% 96%, rgba(255,174,56,.16), transparent 58%), radial-gradient(760px 560px at 95% 6%, rgba(63,164,245,.14), transparent 60%), radial-gradient(700px 520px at 4% 92%, rgba(126,87,194,.12), transparent 60%), #ECEAE3' }}>
      <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 20, display: 'flex', gap: 8 }}>
        {inGame && <ControlsMenu paused={paused} onPause={pause} onUnpause={unpause} onSkip={skip} onReveal={reveal} onEnd={endGame} />}
        <button onClick={toggleFs} aria-label="Helskärm" title="Helskärm" style={iconBtn}>{isFs ? '🡼' : '⛶'}</button>
        <button onClick={toggleMute} aria-label="Ljud på/av" title="Ljud på/av" style={iconBtn}>{muted ? '🔇' : '🔊'}</button>
      </div>
      {phase === 'lobby' && <HostLobby pin={pin} joinUrl={joinUrl} qr={qr} players={withPhotos(players)} notice={notice} quiz={quiz} quizzes={quizzes} onPickQuiz={pickQuiz} onStart={start} />}
      {phase === 'countdown' && <HostCountdown n={count} paused={paused} />}
      {phase === 'preview' && <HostPreview question={q} qIndex={q.qIndex} total={q.total} paused={paused} muted={muted} />}
      {phase === 'question' && <HostQuestion qIndex={q.qIndex} total={q.total} question={q} timeLeft={timeLeft} timeLimit={q.timeLimit} answeredCount={answered.count} playerCount={answered.total || players.length} paused={paused} muted={muted} />}
      {phase === 'results' && <HostResults question={resultsQuestion} distribution={results.distribution || []} leaderboard={withPhotos(results.leaderboard)} onNext={next} isLast={results.isLast} answer={results.answer} unit={results.unit} guesses={withPhotos(results.guesses)} />}
      {phase === 'winner' && <HostWinner podium={withPhotos(podium)} onRestart={restart} onNewGame={resetGame} />}
    </main>
  );
}

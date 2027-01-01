'use client';
import { useEffect, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { getSocket } from '@/lib/socketClient';
import { Sound } from '@/lib/sound';
import { TEAMS } from '@/lib/teams';
import { loadMap } from '@/components/WorldMap';
import { PlayerJoin, PlayerTeams, PlayerWaiting, PlayerPreview, PlayerAnswer, PlayerFeedback } from '@/components/Player';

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
  const [setup, setSetup] = useState({ mode: 'solo', sizes: null }); // how we play, see lib/teams.js
  const [team, setTeam] = useState(null);      // my team's id when everybody has a phone
  const [choosing, setChoosing] = useState(false); // wants another team
  const [lobby, setLobby] = useState(false);   // the game hasn't started: teams can be chosen
  const [place, setPlace] = useState(null);    // where my team ended up: { rank, shared }
  const me = useRef({ id: null, team: null });
  const tick = useRef(null);
  const session = useRef(null);
  const pending = useRef(null); // { key, answer } until the server confirms it

  function saveSession(sess) { session.current = sess; try { localStorage.setItem('mq_player', JSON.stringify(sess)); } catch (e) {} }
  function joinAgain(message, keepName = true) {
    const { pin, name: nm } = session.current || {};
    setAgain({ pin: pin || '', name: keepName ? nm || '' : '' });
    clearSession(); clearAnswer(); setPaused(false); setWaitsFor(null); setError(message); setPhase('join');
  }
  function clearSession() { session.current = null; try { localStorage.removeItem('mq_player'); } catch (e) {} }

  function applyJoined(res) {
    setName(res.name); setAvatar(res.avatar || null); setError(''); setWaitsFor(res.waitsFor || null); setPaused(false); setPhase('waiting');
    setSetup(res.setup); setLobby(res.lobby); setTeam(res.team); setChoosing(false);
    me.current = { id: res.playerId, team: res.team };
  }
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
          if (res && res.ok) { setLocked(false); applyJoined(res); }
          else if (res && res.joinAgain) joinAgain(res.error);
          else { clearSession(); setPhase('join'); }
        });
      }
    };
    if (s.connected) onConnect(); else s.on('connect', onConnect);

    s.on('room:setup', (d) => setSetup(d));
    s.on('you:in', applyJoined); // joined late and has a team now
    s.on('you:team', (d) => { me.current.team = d.team; setTeam(d.team); setChoosing(false); });
    s.on('game:countdown', () => { setLobby(false); setWaitsFor(null); setPaused(false); setPhase('waiting'); });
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
    s.on('game:over', (d) => {
      const mine = d.places && d.places.find((x) => x.id === (me.current.team ?? me.current.id));
      setPlace(mine ? { rank: mine.rank, shared: d.places.filter((x) => x.rank === mine.rank).length > 1 } : null);
      setPaused(false); setPhase('over');
    });
    s.on('room:reset', () => { setLobby(true); setWaitsFor(null); clearAnswer(); setPaused(false); setPhase('waiting'); });
    s.on('room:cleared', (d) => {
      if (d && d.why === 'shared') joinAgain('Nu spelar ni i lag med en mobil. Bara en i varje lag går med.', false);
      else if (d && d.why) joinAgain('Nu har alla var sin mobil. Gå med med ditt eget namn.', false);
      else joinAgain('Spelet nollställdes. Gå med igen.');
    });
    s.on('you:removed', () => { clearSession(); clearAnswer(); setPaused(false); setWaitsFor(null); setError('Värden tog bort dig från spelet'); setPhase('join'); });
    s.on('host:left', () => { clearSession(); setError('Värden avslutade spelet'); setPhase('join'); });
    return () => { s.off('connect', onConnect); ['room:setup', 'you:in', 'you:team', 'game:countdown', 'game:preview', 'game:question', 'you:locked', 'game:paused', 'game:resumed', 'you:result', 'game:over', 'room:reset', 'room:cleared', 'you:removed', 'host:left'].forEach((e) => s.off(e)); };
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
      clearAnswer(); applyJoined(res); Sound.tick();
      saveSession({ pin: String(pin).trim(), token: res.token, name: res.name });
    });
  }

  function submit(answer) {
    if (locked || sending || paused) return;
    pending.current = { key: q.key, answer };
    setSending(true); Sound.tick();
    sendPending();
  }

  const we = setup.mode === 'shared'; // the phone belongs to a whole team
  const you = we ? 'Ni' : 'Du';
  const myTeam = setup.mode === 'teams' && team != null ? TEAMS[team] : null;
  if (phase === 'join') return <Center><PlayerJoin onJoin={join} error={error} initialPin={again.pin || initialPin} initialName={again.name} /></Center>;
  // Joined during the game: choose a team before anything else, whatever the others are doing
  const noTeam = setup.mode === 'teams' && !myTeam;
  if ((noTeam && phase !== 'over') || (phase === 'waiting' && lobby && myTeam && choosing)) return <Center><PlayerTeams sizes={setup.sizes || []} team={team} late={!lobby} onPick={(t) => getSocket().emit('player:team', { team: t }, () => setChoosing(false))} /></Center>;
  const waiting = { name, avatar, we, team: myTeam };
  if (paused && (phase === 'waiting' || phase === 'preview')) return <Center><PlayerWaiting {...waiting} title="Pausad" subtitle={waitsFor === 'question' ? `Spelet fortsätter snart. ${you} är med från nästa fråga.` : 'Spelet fortsätter snart.'} /></Center>;
  const late = waitsFor === 'game' ? `Spelet är snart slut. ${you} är med i nästa omgång.` : waitsFor ? `${you} är med från nästa fråga. Titta på storbilden så länge.` : null;
  if (phase === 'waiting') return <Center><PlayerWaiting {...waiting} subtitle={late} onChangeTeam={lobby && myTeam ? () => setChoosing(true) : null} /></Center>;
  if (phase === 'preview') return <Center><PlayerPreview qIndex={q.qIndex} total={q.total} double={q.double} /></Center>;
  if (phase === 'question') return <Center><PlayerAnswer qKey={q.key} qLabel={`Fråga ${q.qIndex + 1} · ${myTeam ? `${myTeam.emoji} ` : ''}${name}`} timeLeft={timeLeft} locked={locked} sending={sending} paused={paused} type={q.type} choiceCount={(q.choices || []).length} choices={q.choices} min={q.min} max={q.max} unit={q.unit} area={q.area} double={q.double} onSubmit={submit} /></Center>;
  if (phase === 'results') return <Center><PlayerFeedback {...result} we={we} /></Center>;
  if (phase === 'over') {
    const next = waitsFor || noTeam; // never got to play
    const nth = place && !next && (place.rank === 1
      ? `${myTeam ? 'Ditt lag' : 'Ni'} ${place.shared ? 'delar segern' : 'vann'}! 🏆`
      : `${myTeam ? 'Ditt lag' : 'Ni'} kom på ${place.shared ? 'delad ' : ''}plats ${place.rank}`);
    return <Center><PlayerWaiting {...waiting} title={nth || 'Spelet är slut'} subtitle={next ? `${you} är med i nästa omgång.` : `Tack för att ${you.toLowerCase()} spelade! Kolla storbilden för vinnaren.`} /></Center>;
  }
  return null;
}

export default function PlayerPage() {
  return <Suspense fallback={null}><PlayerInner /></Suspense>;
}

function Center({ children }) {
  return <main className="qz-player">{children}</main>;
}

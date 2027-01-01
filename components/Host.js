'use client';
import { useEffect, useRef, useState } from 'react';
import { Arch, Avatar, DoubleBadge, Flips, Media, Shape, u } from './ui';
import WorldMap, { Pin } from './WorldMap';
import { useLook } from './Studio';
import { SHAPES, YES_NO } from '@/lib/game';
import { BRAND, C, DISPLAY } from '@/lib/brand';
import { MIN_TEAMS, TIME_FACTORS, TEAMS, ranked } from '@/lib/teams';

const big = { fontFamily: DISPLAY, fontWeight: 400, margin: 0 };
const button = { ...big, border: 'none', cursor: 'pointer', background: C.mustard, color: C.ink, borderRadius: u(18), boxShadow: `0 ${u(8)} 0 ${C.mustardDark}`, whiteSpace: 'nowrap' };
const quiet = { border: `2px solid ${C.cream}`, background: C.ground, color: C.cream, borderRadius: 999, padding: `${u(7)} ${u(16)}`, fontSize: `max(13px, ${u(17)})`, fontWeight: 700, cursor: 'pointer', textDecoration: 'none', whiteSpace: 'nowrap', lineHeight: 1.2 };
// In the studio boxes get a lower edge, as if they were thick. --lift is 0 on an upright phone, which has no studio.
const thick = (color, h = 7) => `0 calc(var(--u) * var(--lift) * ${h}) 0 color-mix(in srgb, ${color} 62%, #000), 0 calc(var(--u) * var(--lift) * ${h * 2}) calc(var(--u) * var(--lift) * 22) rgba(0,0,0,calc(var(--lift) * .35))`;
const card = { background: C.cream, color: C.ink };
// Long texts get smaller letters: sizes for up to the given number of characters.
// width is the room for the text, so that the longest word fits on one row.
const fit = (text, sizes, width) => {
  const t = String(text || '');
  const size = (sizes.find(([max]) => t.length <= max) || sizes[sizes.length - 1])[1];
  const longest = Math.max(1, ...t.split(/[\s-]+/).map((w) => w.length));
  return u(width ? Math.min(size, Math.floor(width / (longest * 0.74))) : size);
};

// Everything between the row with the code and the lower edge
function Stage({ children, style }) {
  return <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: `${u(96)} var(--side) ${u(16)}`, position: 'relative', ...style }}>{children}</div>;
}
function Band({ children, style, className = '' }) {
  return <div className={`qz-band ${className}`} style={{ background: C.maroon, padding: `${u(14)} var(--side)`, display: 'flex', alignItems: 'center', gap: u(32), ...style }}>{children}</div>;
}
// The question in a frame like an old TV
function Screen({ children, style }) {
  return <div style={{ ...card, border: `${u(14)} solid ${C.mustard}`, borderRadius: u(52), padding: `${u(26)} calc(var(--side) * .75)`, display: 'flex', flexDirection: 'column', gap: u(16), minWidth: 0, boxShadow: thick(C.mustard, 9), ...style }}>{children}</div>;
}

// The code stays in the corner during the whole game, for those who come late
export function JoinCorner({ pin, qr, joinUrl }) {
  return (
    <div style={{ ...card, position: 'absolute', zIndex: 5, left: 'var(--side)', top: u(8), height: u(80), borderRadius: u(14), display: 'flex', alignItems: 'center', gap: u(12), padding: `${u(3)} ${u(18)} ${u(3)} ${u(3)}` }}>
      <span style={{ background: '#fff', borderRadius: u(11), width: u(74), height: u(74), padding: u(2) }}>
        {qr && <img src={qr} alt="QR-kod för att gå med" style={{ width: '100%', height: '100%', display: 'block' }} />}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: u(5), whiteSpace: 'nowrap' }}>
        <span style={{ ...big, fontSize: u(32), lineHeight: 1 }} aria-label={`Kod ${pin}`}>{pin.slice(0, 3)} {pin.slice(3)}</span>
        <span className="qz-url" style={{ fontSize: u(17), fontWeight: 800, lineHeight: 1.1 }}>{joinUrl}</span>
      </span>
    </div>
  );
}

// All players, to remove somebody. Two taps, because a mistake can't be undone.
export function PlayerList({ players, chosen, setup, onKick, onTeam, onClose }) {
  const teams = setup.mode === 'teams' ? setup.sizes : null;
  const what = setup.mode === 'shared' ? 'Lag' : 'Spelare';
  const [sure, setSure] = useState(teams ? null : chosen);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const small = { border: 'none', cursor: 'pointer', borderRadius: 999, padding: '9px 16px', fontSize: 16, fontWeight: 800, fontFamily: 'inherit', whiteSpace: 'nowrap' };
  const list = [...players].sort((a, b) => (b.id === chosen) - (a.id === chosen) || a.name.localeCompare(b.name, 'sv'));
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'rgba(11,44,38,.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={what} onClick={(e) => e.stopPropagation()} style={{ ...card, width: 520, maxWidth: '100%', maxHeight: '86vh', borderRadius: 24, padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 style={{ ...big, fontSize: 26 }}>{what} ({players.length})</h2>
          <button autoFocus onClick={onClose} style={{ ...small, background: C.sand, color: C.ink }}>Stäng</button>
        </div>
        <div className="qz-scroll">
          {list.length === 0 && <p style={{ fontSize: 18, margin: '8px 0' }}>{setup.mode === 'shared' ? 'Inga lag är med.' : 'Inga spelare är med.'}</p>}
          {list.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 2px', borderTop: `1px solid ${C.sand}`, fontSize: 19, fontWeight: 700 }}>
              <Avatar avatar={p.avatar} initial={p.initial} color={p.color} size={36} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={oneLine}>{p.name}</div>
                {(!p.connected || p.waiting) && <div style={{ fontSize: 15, fontWeight: 600, color: C.brown }}>{!p.connected ? 'Frånkopplad' : teams && p.team == null ? 'Väljer lag på mobilen' : 'Väntar på att få börja'}</div>}
              </div>
              {teams && sure !== p.id && (
                <select aria-label={`Lag för ${p.name}`} value={p.team ?? ''} onChange={(e) => onTeam(p.id, Number(e.target.value))}
                  style={{ ...small, padding: '9px 8px', borderRadius: 12, maxWidth: 190, minWidth: 0, background: p.team == null ? C.sand : TEAMS[p.team].color, color: p.team == null ? C.ink : TEAMS[p.team].fg }}>
                  {p.team == null && <option value="">Välj lag…</option>}
                  {teams.map((_, i) => <option key={i} value={i} style={{ background: C.cream, color: C.ink }}>{TEAMS[i].emoji} {TEAMS[i].name}</option>)}
                </select>
              )}
              {sure === p.id
                ? <><button onClick={() => setSure(null)} style={{ ...small, background: C.sand, color: C.ink }}>Ångra</button><button onClick={() => onKick(p.id)} style={{ ...small, background: C.red, color: '#fff' }}>Ja, ta bort</button></>
                : <button onClick={() => setSure(p.id)} aria-label={`Ta bort ${p.name}`} style={{ ...small, background: 'transparent', color: C.red, boxShadow: `inset 0 0 0 2px ${C.red}` }}>Ta bort</button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
const Paused = () => <span role="status" style={{ background: C.red, color: '#fff', borderRadius: 999, padding: '.35em .8em', fontSize: u(18), fontWeight: 800 }}>Pausad</span>;

function CopyLinkButton({ pin }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    if (typeof window === 'undefined') return;
    const link = `${window.location.origin}/?pin=${pin}`;
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  };
  return <button onClick={copy} style={quiet}>{copied ? '✓ Kopierad' : 'Kopiera länk'}</button>;
}

function OptionTile({ i, text, type }) {
  const tf = type === 'truefalse';
  const s = tf ? YES_NO[i] : SHAPES[i];
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', borderRadius: u(18), overflow: 'hidden', background: s.color, color: s.fg, minHeight: u(84), boxShadow: thick(s.color), animation: 'qzRise .38s ease both', animationDelay: `${i * 70}ms` }}>
      <div style={{ width: u(108), flex: 'none', alignSelf: 'stretch', background: 'rgba(0,0,0,.16)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: u(60), fontWeight: 800 }}>
        {tf ? s.mark : <Shape index={i} size={u(64)} />}
      </div>
      <span style={{ ...big, flex: 1, minWidth: 0, padding: `${u(10)} ${u(24)}`, fontSize: fit(text, [[12, 42], [24, 32], [44, 26], [999, 21]], 352), lineHeight: 1.15, overflowWrap: 'anywhere' }}>{text}</span>
    </div>
  );
}

// The image gets sharper as the time runs out and is clear when a tenth is left.
// Works from endsAt, not the whole seconds on the clock, so it is never shown
// sharp by mistake when the page is opened in the middle of a question.
function BlurredImage({ src, endsAt, timeLimit, paused, max }) {
  const leftNow = () => (endsAt ? Math.min(1, Math.max(0, (endsAt - Date.now()) / (timeLimit * 1000))) : 1);
  const [left, setLeft] = useState(leftNow);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (paused || !endsAt) return;
    setLeft(leftNow());
    const t = setInterval(() => setLeft(leftNow()), 250);
    return () => clearInterval(t);
  }, [endsAt, paused, timeLimit]);
  if (err) return <Media image={src} max={max} />;
  const blur = 70 * Math.pow(Math.max(0, (left - 0.1) / 0.9), 1.6);
  return (
    <div style={{ display: 'flex', justifyContent: 'center' }}>
      <div style={{ overflow: 'hidden', borderRadius: 18, background: '#F0D9AC', maxWidth: '100%' }}>
        <img src={src} alt="Suddig bild" onError={() => setErr(true)} style={{ display: 'block', height: max, maxWidth: '100%', objectFit: 'cover', filter: blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : 'none', transition: 'filter .25s linear' }} />
      </div>
    </div>
  );
}

// Everybody's pin and the right place. Names only on the closest, or it gets crowded:
// three in a small group, otherwise just the winner.
function MapResults({ area, answer, place, guesses }) {
  const tag = { background: C.cream, color: C.ink, borderRadius: 8, padding: '2px 8px', fontSize: u(16), fontWeight: 800, whiteSpace: 'nowrap', boxShadow: '0 1px 4px rgba(0,0,0,.3)' };
  const stack = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 };
  const marks = guesses.map((g, i) => ({
    key: g.id, lat: g.guess.lat, lon: g.guess.lon, z: 200 - i,
    node: (
      <div style={{ ...stack, animation: 'qzRise .4s ease both', animationDelay: `${Math.min(i, 12) * 60}ms` }}>
        {i < (guesses.length > 8 ? 1 : 3) && <span style={tag}>{g.name}</span>}
        <Pin color={g.color} size={i < 3 ? 38 : 28}><Avatar avatar={g.avatar} initial={g.initial} color={g.color} size={i < 3 ? 22 : 16} /></Pin>
      </div>
    ),
  }));
  marks.push({
    key: 'facit', ...answer, z: 300,
    node: (
      <div style={{ position: 'relative', width: 26, height: 26, transform: 'translateY(50%)' }}>
        <div style={{ width: 26, height: 26, borderRadius: '50%', background: C.mustard, border: `4px solid ${C.cream}`, boxShadow: `0 0 0 3px ${C.ink}`, animation: 'qzPop .5s ease both' }} />
        <span style={{ ...tag, position: 'absolute', top: 34, left: '50%', transform: 'translateX(-50%)', background: C.ink, color: C.cream, fontSize: u(18) }}>{place || 'Rätt plats'}</span>
      </div>
    ),
  });
  return <WorldMap area={area} marks={marks} fit line={guesses[0] && [guesses[0].guess, answer]} height={u(365)} label="Karta med allas pins och rätt plats" />;
}

const guessText = (g, unit) => `${g.guess}${unit ? ` ${unit}` : ''}`;
const TeamMark = ({ id }) => (id == null ? null : <span title={TEAMS[id].name}> {TEAMS[id].emoji}</span>);
function GuessRow({ g, first, children, delay = 0 }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: u(12), background: first ? C.mustard : C.cream, color: C.ink, borderRadius: u(14), padding: `${u(8)} ${u(16)}`, fontSize: u(22), fontWeight: 700, minWidth: 0, animation: 'qzRise .35s ease both', animationDelay: `${delay}ms` }}>
      {first && <span aria-hidden="true">🎯</span>}
      <Avatar avatar={g.avatar} initial={g.initial} color={g.color} size={u(34)} />
      {children}
    </div>
  );
}
const oneLine = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

function OrderResults({ question, distribution }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: u(12) }}>
      <span style={{ fontSize: u(24), fontWeight: 800 }}>Rätt ordning</span>
      {question.correct.map((c, i) => (
        <div key={c} style={{ display: 'flex', alignItems: 'center', gap: u(18), padding: `${u(14)} ${u(22)}`, borderRadius: u(16), background: SHAPES[c].color, color: SHAPES[c].fg, boxShadow: thick(SHAPES[c].color, 5), animation: 'qzRise .4s ease both', animationDelay: `${i * 250}ms` }}>
          <span style={{ ...big, fontSize: u(32) }}>{i + 1}</span>
          <span style={{ flex: 1, fontSize: u(25), fontWeight: 800, lineHeight: 1.15 }}>{question.choices[c]}</span>
          {question.facts && question.facts[i] && <span style={{ ...big, fontSize: u(26) }}>{question.facts[i]}</span>}
          <span style={{ fontSize: u(19), fontWeight: 700, background: 'rgba(0,0,0,.18)', borderRadius: 999, padding: `${u(4)} ${u(12)}`, whiteSpace: 'nowrap' }}>{distribution[i]} rätt</span>
        </div>
      ))}
    </div>
  );
}

const MODE_NAMES = [['solo', 'Alla mot alla'], ['teams', 'Lag med var sin mobil'], ['shared', 'Lag med en mobil']];
const TIME_NAMES = { 1: 'Vanlig tid', 2: 'Dubbel tid', 3: 'Tredubbel tid' };

// The quizzes in a list that opens, with the number of questions in each
function QuizPicker({ quiz, quizzes, onPick }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const count = (q) => q.count ?? (q.questions && q.questions.length);
  const close = () => { setOpen(false); box.current?.querySelector('button')?.focus(); };
  useEffect(() => { if (open) (box.current.querySelector('[aria-selected="true"]') || box.current.querySelector('[role="option"]'))?.focus(); }, [open]);
  const keys = (e) => {
    if (e.key === 'Escape') { close(); return; }
    const all = [...box.current.querySelectorAll('[role="option"]')], at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined && all[to]) { e.preventDefault(); all[to].focus(); }
  };
  const row = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: u(14), width: '100%', border: 'none', background: 'transparent', color: C.ink, cursor: 'pointer', textAlign: 'left', borderRadius: u(12), padding: `${u(10)} ${u(14)}`, fontSize: `max(15px, ${u(20)})`, fontWeight: 800, lineHeight: 1.2, textDecoration: 'none' };
  return (
    <div ref={box} className="qz-quiz" onKeyDown={open ? keys : undefined}>
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={`Välj quiz. ${quiz.title || 'Inget valt'}`}
        style={{ ...card, border: 'none', cursor: 'pointer', width: '100%', height: '100%', borderRadius: u(12), padding: `0 ${u(14)}`, display: 'flex', alignItems: 'center', gap: u(10), fontSize: `max(15px, ${u(20)})`, fontWeight: 800, boxShadow: thick(C.sand, 4) }}>
        <span style={{ ...oneLine, flex: 1, textAlign: 'left' }}>{quiz.title || 'Välj quiz…'}</span><span aria-hidden="true">▾</span>
      </button>
      {open && (
        <>
          <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 25 }} />
          <div style={{ ...card, position: 'absolute', zIndex: 26, top: 'calc(100% + 8px)', right: 0, width: u(380), maxWidth: 'calc(100vw - 24px)', borderRadius: u(18), padding: u(10), boxShadow: '0 18px 50px -14px rgba(0,0,0,.6)' }}>
            <div role="listbox" aria-label="Välj quiz" className="qz-scroll" style={{ maxHeight: `min(60vh, ${u(400)})` }}>
              {quizzes.map((q) => (
                <button key={q.id} role="option" aria-selected={q.id === quiz.id} onClick={() => { onPick(q.id); close(); }} style={{ ...row, background: q.id === quiz.id ? C.mustard : 'transparent' }}>
                  <span style={{ minWidth: 0 }}>{q.title}</span><span style={{ fontSize: `max(13px, ${u(16)})`, fontWeight: 700, whiteSpace: 'nowrap' }}>{count(q)} {count(q) === 1 ? 'fråga' : 'frågor'}</span>
                </button>
              ))}
            </div>
            <div style={{ height: 2, background: C.sand, margin: `${u(8)} ${u(6)}` }} />
            <a href="/admin" target="mild-admin" onClick={close} style={row}><span>＋ Skapa eller redigera quiz</span></a>
          </div>
        </>
      )}
    </div>
  );
}

const MODE_HOW = { solo: 'Var och en samlar egna poäng', teams: 'Alla svarar, laget får snittet', shared: 'Laget svarar tillsammans på en mobil' };

// How we play. What only matters in one of the ways is shown only there.
function ModeDialog({ setup, studio, onSetup, onClose }) {
  const [mode, setMode] = useState(setup.mode);
  const [teams, setTeams] = useState(setup.sizes ? setup.sizes.length : 4);
  const [time, setTime] = useState(setup.timeFactor);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const done = () => {
    const d = {};
    if (mode !== setup.mode) d.mode = mode;
    if (mode === 'teams' && teams !== setup.sizes?.length) d.teams = teams;
    if (mode === 'shared' && time !== setup.timeFactor) d.timeFactor = time;
    if (Object.keys(d).length) onSetup(d);
    onClose();
  };
  const pick = (on) => ({ border: 'none', cursor: 'pointer', borderRadius: 14, background: on ? C.mustard : C.sand, color: C.ink, fontWeight: 800, boxShadow: on ? `0 4px 0 ${C.mustardDark}` : 'none' });
  const choices = (label, list, value, set) => (
    <div role="group" aria-label={label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
      <span style={{ fontSize: 18, fontWeight: 800 }}>{label}</span>
      <span style={{ display: 'flex', gap: 8 }}>{list.map(([v, text]) => <button key={v} aria-pressed={v === value} onClick={() => set(v)} style={{ ...pick(v === value), padding: '10px 15px', fontSize: 17 }}>{text}</button>)}</span>
    </div>
  );
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'rgba(11,44,38,.75)', display: 'flex', padding: 16, overflow: 'auto' }}>
      <div role="dialog" aria-modal="true" aria-label="Spelsätt" onClick={(e) => e.stopPropagation()} style={{ ...card, margin: 'auto', width: 540, maxWidth: '100%', borderRadius: 24, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ ...big, fontSize: 28, marginBottom: 4 }}>Hur vill ni spela?</h2>
        {MODE_NAMES.map(([m, label]) => (
          <button key={m} autoFocus={m === setup.mode} aria-pressed={m === mode} onClick={() => setMode(m)} style={{ ...pick(m === mode), textAlign: 'left', padding: '11px 18px', fontSize: 20, lineHeight: 1.25 }}>{label}<span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{MODE_HOW[m]}</span></button>
        ))}
        {mode === 'teams' && choices('Antal lag', TEAMS.slice(MIN_TEAMS - 1).map((_, i) => [i + MIN_TEAMS, i + MIN_TEAMS]), teams, setTeams)}
        {mode === 'shared' && choices('Svarstid', TIME_FACTORS.map((f) => [f, TIME_NAMES[f]]), time, setTime)}
        <button onClick={done} style={{ ...big, alignSelf: 'center', marginTop: 6, border: 'none', cursor: 'pointer', background: C.mustard, color: C.ink, borderRadius: 16, padding: '12px 44px', fontSize: 24, boxShadow: `0 6px 0 ${C.mustardDark}` }}>Klar</button>
        <div style={{ borderTop: studio.tall ? 'none' : `2px solid ${C.sand}`, marginTop: 8, paddingTop: studio.tall ? 0 : 12 }}>
          {!studio.tall && choices('3D-grafik', [[true, 'På'], [false, 'Av']], studio.wanted, studio.turn)}
          {studio.state === 'slow' && <p style={{ margin: '8px 0 0', fontSize: 15, fontWeight: 600 }}>3D stängdes av för att datorn inte hann med. Studion visas rakt framifrån i stället.</p>}
          {studio.state === 'failed' && <p style={{ margin: '8px 0 0', fontSize: 15, fontWeight: 600 }}>3D går inte att visa på den här datorn. Studion visas rakt framifrån i stället.</p>}
        </div>
      </div>
    </div>
  );
}

// A player as a figure in the studio: drawn by lib/studio3d.js, or as a picture of the same
// figure from the front with the face on top. public/studio has one picture per colour.
function Body({ p, h, mood, delay = 0, ...data }) {
  const flat = useLook() === 'flat', gone = p.connected === false;
  return (
    <span data-3d="fig" data-key={p.id} data-mood={mood} data-delay={delay} {...data} style={{ position: 'absolute', bottom: 0, left: '50%', width: u(h * 0.6), marginLeft: u(h * -0.3), height: u(h) }}>
      {flat && (
        <span className={mood === 'glad' ? 'qz-glad' : undefined} style={{ position: 'absolute', inset: 0, display: 'block', opacity: gone ? .6 : 1, animation: `qzDrop .6s cubic-bezier(.3,1.2,.5,1) ${delay}s both` }}>
          <img src={`/studio/figur-${(p.color || C.red).slice(1).toLowerCase()}${mood === 'glad' ? '-glad' : ''}.webp`} alt="" style={{ position: 'absolute', left: '50%', bottom: u(h * -0.04), width: u(h), height: u(h * 1.28), marginLeft: u(h * -0.5), filter: gone ? 'grayscale(1)' : undefined }} />
          <span style={{ position: 'absolute', left: '50%', bottom: u(h * 0.472), marginLeft: u(h * -0.24), display: 'flex' }}><Avatar avatar={p.avatar} initial={p.initial} color={p.color} bg={p.bg} size={u(h * 0.48)} /></span>
        </span>
      )}
    </span>
  );
}
// h is the height of the figure and w the room for the name
function Figure({ p, w, h, font = 15, onClick, title, ...data }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} title={title} style={{ position: 'relative', border: 'none', background: 'none', padding: 0, width: u(w), height: u(h + font * 0.5), cursor: onClick ? 'pointer' : undefined, flex: 'none' }}>
      <span style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: u(h) }}><Body p={p} h={h} {...data} /></span>
      <span style={{ ...card, ...oneLine, position: 'absolute', bottom: 0, left: '50%', transform: 'translateX(-50%)', maxWidth: '97%', borderRadius: u(6), padding: `${u(font * 0.18)} ${u(font * 0.45)}`, fontSize: u(font), fontWeight: 800, lineHeight: 1.15, boxShadow: thick(C.sand, 2) }}>{p.name}{p.connected === false && ' (borta)'}</span>
    </Tag>
  );
}
// The coloured box that a team or a winner stands on
const Block = ({ id, color, style, children, ...data }) => <div className="qz-block" data-3d="block" data-key={id} data-color={color} {...data} style={{ '--block': color, ...style }}>{children}</div>;
const MANY = 42; // more than this is easier to read as a list of names

// All figures in one to three rows
function Panel({ players, shared, onPlayer }) {
  const n = players.length, rows = n <= 10 ? 1 : n <= 22 ? 2 : 3, per = Math.ceil(n / rows);
  const w = Math.min(shared ? 160 : 104, 800 / per), h = Math.min([0, 124, 90, 66][rows], w * (shared ? 1.2 : 1.4));
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: u(3), alignItems: 'center' }}>
      {Array.from({ length: rows }).map((_, k) => rows - 1 - k).map((k) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'center', position: 'relative' }}>
          {k > 0 && <span className="qz-shelf" aria-hidden="true" style={{ top: u(h - 1) }} />}
          {players.slice(k * per, (k + 1) * per).map((p) => <Figure key={p.id} p={p} w={w} h={h} font={[0, 17, 15, 12.5][rows]} data-row="" onClick={() => onPlayer(p.id)} title={`Ta bort ${p.name}`} />)}
        </div>
      ))}
    </div>
  );
}

// The teams in the lobby with their players
function LobbyTeams({ players, sizes, onPlayer }) {
  const name = (p) => (
    <button key={p.id} onClick={() => onPlayer(p.id)} title={`Flytta eller ta bort ${p.name}`} style={{ ...card, border: 'none', cursor: 'pointer', opacity: p.connected ? 1 : .55, display: 'inline-flex', alignItems: 'center', gap: u(5), borderRadius: u(8), padding: `${u(3)} ${u(8)} ${u(3)} ${u(4)}`, fontSize: `max(11px, ${u(16)})`, fontWeight: 800, lineHeight: 1.2, maxWidth: '100%', animation: 'qzPop .42s cubic-bezier(.2,1.3,.4,1) both' }}>
      <Avatar avatar={p.avatar} initial={p.initial} color={p.color} size={u(21)} /><span style={oneLine}>{p.name}</span>
    </button>
  );
  const group = { display: 'flex', flexWrap: 'wrap', gap: u(5), alignContent: 'flex-start' };
  const undecided = players.filter((p) => p.team == null);
  const d3 = useLook(), N = sizes.length, col = 740 / N - 8, most = Math.max(1, ...sizes);
  const rows = col / most >= 50 ? 1 : 2, w = Math.min(100, col / Math.ceil(most / rows)), h = Math.min(rows === 1 ? 104 : 74, w * 1.35);
  if (d3 && w >= 40) {
    return (
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: u(8) }}>
        {undecided.length > 0 && <div style={{ ...group, alignItems: 'center' }}><span style={{ fontSize: u(17), fontWeight: 700 }}>Väljer lag:</span>{undecided.map(name)}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${N}, minmax(0,1fr))`, gap: u(8), alignItems: 'end' }}>
          {sizes.map((n, i) => (
            <div key={i} style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', position: 'relative', zIndex: 1, marginBottom: u(-4) }}>
                {players.filter((p) => p.team === i).map((p) => <Figure key={p.id} p={p} w={w} h={h} font={w < 60 ? 12 : 14} onClick={() => onPlayer(p.id)} title={`Flytta eller ta bort ${p.name}`} />)}
              </div>
              <Block id={i} color={TEAMS[i].color} style={{ color: TEAMS[i].fg, height: u(42), padding: `0 ${u(12)}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: u(6), fontSize: u(N > 4 ? 15 : 18), fontWeight: 800 }}><span style={oneLine}>{TEAMS[i].emoji} {N > 4 ? TEAMS[i].name.split(' ')[1] : TEAMS[i].name}</span><span>{n}</span></Block>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="qz-scroll" style={{ flex: 1, minWidth: 0, maxHeight: u(214), display: 'flex', flexDirection: 'column', gap: u(8) }}>
      {undecided.length > 0 && <div style={{ ...group, alignItems: 'center' }}><span style={{ fontSize: u(17), fontWeight: 700 }}>Väljer lag:</span>{undecided.map(name)}</div>}
      <div className="qz-lobby-teams" style={{ gap: u(8), '--teams': sizes.length > 4 ? 3 : sizes.length }}>
        {sizes.map((n, i) => (
          <div key={i} style={{ background: TEAMS[i].color, color: TEAMS[i].fg, borderRadius: u(14), padding: u(8), minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: u(6), fontSize: `max(12px, ${u(18)})`, fontWeight: 800, marginBottom: u(6) }}><span style={oneLine}>{TEAMS[i].emoji} {TEAMS[i].name}</span><span>{n}</span></div>
            <div style={group}>{players.filter((p) => p.team === i).map(name)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HostLobby({ pin, joinUrl, players, quiz, quizzes, notice, setup, studio, onSetup, onPickQuiz, onStart, onPlayer, qr }) {
  const d3 = useLook();
  const [how, setHow] = useState(false); // the dialog for how we play is open
  const shared = setup.mode === 'shared';
  const n = players.length;
  const here = players.filter((p) => p.connected).length;
  const ready = here > 0 && quiz.id;
  const s = n <= (shared ? 4 : 8) ? 30 : n <= (shared ? 9 : 16) ? 24 : n <= 28 ? 18 : 15; // teams have longer names
  return (
    <>
      <div className="qz-lobby" style={{ minHeight: u(d3 ? 400 : 470) }}>
        {!d3 && <Arch r={460} step={45} unit={u} />}
        <div style={{ position: 'relative', flex: 1, padding: `${u(28)} 0 ${u(24)} var(--side)`, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: u(16) }}>
          <h1 className="qz-title" style={{ ...big, lineHeight: 1 }}><span className="qz-sign" data-3d="title" style={{ whiteSpace: 'nowrap', display: 'inline-block', position: 'relative', color: d3 ? 'transparent' : undefined }}>{BRAND.name}{d3 === 'flat' && <img src="/studio/namn.webp" alt="" />}</span></h1>
          <div className="qz-choose">
            <QuizPicker quiz={quiz} quizzes={quizzes} onPick={onPickQuiz} />
            <button onClick={() => setHow(true)} aria-haspopup="dialog" style={{ ...quiet, padding: `0 ${u(18)}`, height: u(44), minHeight: 36 }}>⚙ Spelsätt</button>
          </div>
          {notice && <div role="alert" style={{ background: C.red, color: '#fff', borderRadius: u(14), padding: `${u(8)} ${u(18)}`, fontSize: u(20), fontWeight: 700 }}>{notice}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: u(20), alignItems: 'flex-start', margin: 'auto 0' }}>
            <h2 style={{ margin: 0, fontSize: u(36), lineHeight: 1.1, fontWeight: 800 }}>Skriv koden i mobilen</h2>
            <Flips text={`${pin.slice(0, 3)} ${pin.slice(3)}`} label={`Kod ${pin}`} w={96} unit={(n) => `calc(var(--pin) * ${n})`} />
            <CopyLinkButton pin={pin} />
          </div>
        </div>
        <div className="qz-qr" style={{ position: 'relative', width: u(320), paddingBottom: u(18), display: 'flex', flexDirection: 'column', alignItems: 'center', gap: u(12) }}>
          <div className="qz-hang" data-3d="qr" style={{ position: 'relative', background: '#fff', borderRadius: u(20), padding: u(10), width: u(222), height: u(222), boxShadow: thick('#ffffff', 5) }}>
            {qr && <img src={qr} alt="QR-kod för att gå med" style={{ width: '100%', height: '100%', display: 'block' }} />}
          </div>
          <div style={{ fontSize: fit(joinUrl, [[24, 22], [34, 19], [999, 16]]), fontWeight: 800, textAlign: 'center', lineHeight: 1.25, overflowWrap: 'anywhere', ...(d3 && { background: C.ground, borderRadius: u(14), padding: `${u(7)} ${u(16)}` }) }}>Skanna eller gå till<br />{joinUrl}</div>
        </div>
      </div>
      {how && <ModeDialog setup={setup} studio={studio} onSetup={onSetup} onClose={() => setHow(false)} />}
      <Band className="qz-panel" style={d3 ? { background: 'none', minHeight: u(176), alignItems: 'flex-end', padding: `0 var(--side) ${u(16)}`, gap: u(24) } : { borderTop: `${u(14)} solid ${C.mustard}`, minHeight: u(226) }}>
        <div style={{ ...big, fontSize: u(d3 ? 31 : 38), lineHeight: 1.1, whiteSpace: 'nowrap' }}>{shared ? <>{here} lag<br />är med</> : <>{here} i<br />panelen</>}</div>
        {setup.mode === 'teams' ? <LobbyTeams players={players} sizes={setup.sizes} onPlayer={onPlayer} /> : d3 && n > 0 && n <= MANY ? <Panel players={players} shared={shared} onPlayer={onPlayer} /> : (
        <div className="qz-scroll" style={{ flex: 1, display: 'flex', flexWrap: 'wrap', gap: u(s / 2.6), maxHeight: u(200), alignContent: 'safe center', alignSelf: d3 && !n ? 'flex-end' : 'center', padding: u(4) }}>
          {n === 0 && <span style={{ fontSize: u(26), fontWeight: 600 }}>{shared ? 'Väntar på lag. En i varje lag går med.' : 'Väntar på att spelare ansluter…'}</span>}
          {players.map((p) => (
            <button key={p.id} onClick={() => onPlayer(p.id)} title={`Ta bort ${p.name}`} style={{ ...card, border: 'none', cursor: 'pointer', opacity: p.connected ? 1 : .55, display: 'inline-flex', alignItems: 'center', gap: u(s * 0.35), borderRadius: u(s * 0.4), padding: `${u(s * 0.3)} ${u(s * 0.6)} ${u(s * 0.3)} ${u(s * 0.35)}`, fontSize: u(s), fontWeight: 800, lineHeight: 1.2, animation: 'qzPop .42s cubic-bezier(.2,1.3,.4,1) both' }}>
              <Avatar avatar={p.avatar} initial={p.initial} color={p.color} size={u(s * 1.3)} />
              {p.name}{!p.connected && <span style={{ fontSize: '.7em', fontWeight: 700 }}>frånkopplad</span>}
            </button>
          ))}
        </div>
        )}
        <button onClick={onStart} disabled={!ready} style={{ ...button, fontSize: u(32), lineHeight: 1.2, height: u(138), padding: `0 ${u(28)}`, opacity: ready ? 1 : .5, animation: ready ? 'qzBreathe 2.6s ease-in-out infinite' : 'none' }}>Starta<br />spelet</button>
      </Band>
    </>
  );
}

// Everybody has left or been removed, or has lost the connection. Covers the game, which is paused.
export function HostEmpty({ pin, qr, joinUrl, players, shared, onContinue, onEnd }) {
  const here = players.filter((p) => p.connected && p.team !== null); // null: has not chosen a team yet
  const lost = players.length > 0 && !here.length;
  const [heading, text] = here.length
    ? [`${here.length} ${here.length === 1 ? (shared ? 'nytt lag' : 'ny spelare') : (shared ? 'nya lag' : 'nya spelare')}`, 'Tryck på Fortsätt när alla är med.']
    : players.some((p) => p.connected)
      ? ['Väljer lag på mobilen', 'Spelet kan fortsätta när någon har valt lag.']
    : lost
      ? ['Ingen är ansluten', 'Spelet är pausat och poängen är kvar. Det fortsätter när någon är tillbaka.']
      : [shared ? 'Inga lag kvar' : 'Inga spelare kvar', `Spelet är pausat. Gå med här, så är ${shared ? 'ni' : 'du'} med från nästa fråga.`];
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 15, overflow: 'auto', background: C.ground, display: 'flex', padding: `${u(96)} var(--side) ${u(24)}` }}>
      <Screen style={{ flex: 1, margin: 'auto', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: u(26), minHeight: '100%' }}>
        <div role="status">
          <h1 style={{ ...big, fontSize: u(50), lineHeight: 1.1 }}>{heading}</h1>
          <p style={{ margin: `${u(12)} 0 0`, fontSize: u(25), fontWeight: 700, lineHeight: 1.3 }}>{text}</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: u(36) }}>
          <span style={{ background: '#fff', borderRadius: u(18), width: u(210), height: u(210), padding: u(8) }}>{qr && <img src={qr} alt="QR-kod för att gå med" style={{ width: '100%', height: '100%', display: 'block' }} />}</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: u(14) }}>
            <span style={{ ...big, fontSize: u(84), lineHeight: 1, whiteSpace: 'nowrap' }} aria-label={`Kod ${pin}`}>{pin.slice(0, 3)} {pin.slice(3)}</span>
            <span style={{ fontSize: u(26), fontWeight: 800, overflowWrap: 'anywhere' }}>{joinUrl}</span>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: u(16) }}>
          <button onClick={onEnd} style={{ ...quiet, background: 'transparent', color: C.ink, borderColor: C.ink, fontSize: `max(14px, ${u(22)})`, padding: `${u(13)} ${u(24)}` }}>Avsluta spelet</button>
          {here.length > 0 && <button onClick={onContinue} style={{ ...button, fontSize: u(28), padding: `${u(14)} ${u(30)}` }}>Fortsätt</button>}
        </div>
      </Screen>
    </div>
  );
}

export function HostCountdown({ n, paused }) {
  const d3 = useLook();
  return (
    <div style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(20) }}>
      <Arch r={d3 ? 336 : 560} step={d3 ? 36 : 90} inner={C.ground} unit={u} style={{ left: '50%', top: '50%', transform: 'translate(-50%,-50%)' }} />
      <div style={{ ...big, position: 'relative', fontSize: u(d3 ? 38 : 44) }}>{paused ? 'Pausad' : 'Gör dig redo'}</div>
      <div key={n} style={{ position: 'relative', animation: 'qzPop .4s ease both' }}><Flips text={n} w={d3 ? 160 : 200} unit={u} /></div>
    </div>
  );
}

export function HostPreview({ question, qIndex, total, paused, muted }) {
  const media = question.image || question.video;
  return (
    <Stage>
      <Screen style={{ flex: 1, textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: u(14), fontSize: u(26), fontWeight: 800 }}>
          <span>Fråga {qIndex + 1} av {total}</span>
          {question.double && <DoubleBadge size={u(22)} />}
          {paused && <Paused />}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(22) }}>
          {question.type === 'blur' && <BlurredImage src={question.image} max={u(295)} />}
          <Media image={question.type === 'blur' ? null : question.image} video={question.video} id={question.key} paused={paused} muted={muted} max={u(295)} />
          <h1 style={{ ...big, fontSize: fit(question.text, media ? [[50, 46], [90, 36], [999, 30]] : [[40, 76], [80, 60], [999, 48]]), lineHeight: 1.16, maxWidth: u(1040) }}>{question.text}</h1>
        </div>
        <p style={{ margin: 0, fontSize: u(24), fontWeight: 700 }}>Gör dig redo att svara</p>
      </Screen>
    </Stage>
  );
}

// The time: a flip card with the seconds, and light bulbs that go out
function Timer({ timeLeft, timeLimit }) {
  const lit = Math.ceil((timeLeft / timeLimit) * 20);
  const hurry = timeLeft <= 5;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <span key={hurry ? timeLeft : 'calm'} style={{ animation: hurry && timeLeft > 0 ? 'qzBump .4s ease' : 'none' }}>
        <Flips text={String(timeLeft).padStart(2, '0')} label={`${timeLeft} sekunder kvar`} w={68} unit={u} />
      </span>
      <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(10, auto)', gap: u(9) }}>
        {Array.from({ length: 20 }).map((_, i) => (
          <span key={i} style={{ width: u(34), height: u(34), borderRadius: '50%', transition: 'background .3s ease', border: `${u(3)} solid ${i < lit ? '#FFF3D0' : '#2F6A5D'}`, background: i >= lit ? C.deep : hurry ? '#F0583A' : C.glow }} />
        ))}
      </div>
    </div>
  );
}

const HOW = { multi: 'Välj alla rätta svar', order: 'Lägg dem i rätt ordning på mobilen', map: 'Sätt din pin på mobilen, närmast vinner', closest: 'Gissa på skalan, närmast vinner' };

// An image or a video gets the height that the question's text leaves in the frame.
const MEDIA_TEXT = [[50, 34], [90, 28], [999, 23]];
const roomForMedia = (text, note) => {
  const size = MEDIA_TEXT.find(([max]) => text.length <= max)?.[1] || 23;
  const perLine = 536 / (size * 0.74);
  let lines = 1, used = 0;
  for (const word of text.split(/\s+/)) {
    if (used && used + 1 + word.length > perLine) { lines += 1; used = word.length; } else used += (used ? 1 : 0) + word.length;
  }
  return Math.max(150, Math.min(300, 345 - note - lines * size * 1.16));
};

export function HostQuestion({ qIndex, total, question, timeLeft, timeLimit, answeredCount, playerCount, paused, muted }) {
  const { type, unit } = question;
  const media = question.image || question.video;
  const mediaMax = u(roomForMedia(question.text, question.double ? (HOW[type]?.length > 30 ? 94 : 56) : HOW[type] ? 44 : 0));
  const end = (v) => <span>{v}{unit ? ` ${unit}` : ''}</span>;
  return (
    <Stage>
      <div className="qz-cols" style={{ gridTemplateColumns: 'minmax(0,640fr) minmax(0,508fr)', gap: u(36) }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: u(20), minWidth: 0 }}>
          <Screen style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: u(10), fontSize: u(24), fontWeight: 800 }}>
              <span>Fråga {qIndex + 1} av {total}</span>
              {paused && <Paused />}
              <span><span key={answeredCount} style={{ display: 'inline-block', animation: answeredCount > 0 ? 'qzBump .3s ease' : 'none' }}>{answeredCount}</span> av {playerCount} svar</span>
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: u(16) }}>
              {type === 'blur' && <BlurredImage src={question.image} endsAt={question.endsAt} timeLimit={timeLimit} paused={paused} max={mediaMax} />}
              <Media image={type === 'blur' ? null : question.image} video={question.video} id={question.key} paused={paused} muted={muted} max={mediaMax} />
              <h1 style={{ ...big, fontSize: fit(question.text, media ? MEDIA_TEXT : [[45, 58], [80, 46], [999, 37]], 536), lineHeight: 1.16, overflowWrap: 'break-word' }}>{question.text}</h1>
            </div>
            {(HOW[type] || question.double) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: u(12), flexWrap: 'wrap', fontSize: u(22), fontWeight: 700 }}>
                {question.double && <DoubleBadge size={u(20)} />}{HOW[type]}
              </div>
            )}
          </Screen>
          <Timer timeLeft={timeLeft} timeLimit={timeLimit} />
        </div>

        {type === 'map' ? (
          <div style={{ display: 'flex', minHeight: u(400) }}><WorldMap area={question.area} label="Karta" /></div>
        ) : type === 'closest' ? (
          <div style={{ alignSelf: 'stretch', background: C.mid, borderRadius: u(40), padding: u(40), display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: u(24), animation: 'qzRise .38s ease both' }}>
            <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', height: u(120) }}>
              {Array.from({ length: 11 }).map((_, i) => <span key={i} style={{ width: u(10), borderRadius: u(5), height: i % 5 ? '45%' : '100%', background: i % 5 ? C.cream : C.mustard }} />)}
            </div>
            <div style={{ height: u(18), borderRadius: 999, background: C.mustard }} />
            <div style={{ ...big, display: 'flex', justifyContent: 'space-between', gap: u(16), fontSize: fit(`${question.min}${question.max}${unit || ''}${unit || ''}`, [[14, 40], [24, 28], [999, 20]]) }}>{end(question.min)}{end(question.max)}</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: u(16), minWidth: 0 }}>
            {question.choices.map((c, i) => <OptionTile key={i} i={i} text={c} type={type} />)}
          </div>
        )}
      </div>
    </Stage>
  );
}

function ChoiceResults({ question, distribution }) {
  const max = Math.max(1, ...distribution);
  const correct = new Set([question.correct].flat());
  const tf = question.type === 'truefalse';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: u(12) }}>
      {question.type === 'blur' && <Media image={question.image} max={u(130)} />}
      {question.choices.map((c, i) => {
        const right = correct.has(i);
        const s = tf ? YES_NO[i] : SHAPES[i];
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'stretch', borderRadius: u(16), overflow: 'hidden', background: right ? C.cream : C.mid, color: right ? C.ink : C.cream, boxShadow: thick(right ? C.cream : C.mid, 5), animation: right ? 'qzNudge .45s ease .7s both' : undefined }}>
            <span style={{ width: u(72), flex: 'none', background: s.color, color: s.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: u(38), fontWeight: 800, borderRight: right ? `${u(4)} solid ${C.ink}` : 'none' }}>
              {tf ? s.mark : <Shape index={i} size={u(42)} />}
            </span>
            <div style={{ flex: 1, minWidth: 0, padding: `${u(9)} ${u(20)}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: u(12), fontSize: u(25), fontWeight: 800, lineHeight: 1.15, marginBottom: u(6) }}>
                <span style={{ minWidth: 0 }}>{c}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: u(14), flex: 'none' }}>
                  {right && <span style={{ background: C.ink, color: C.cream, borderRadius: 999, padding: `${u(3)} ${u(14)}`, fontSize: u(20) }}>✓ Rätt</span>}
                  <span className="mono" style={{ fontSize: u(28) }}>{distribution[i]}</span>
                </span>
              </div>
              <div style={{ height: u(12), borderRadius: u(6), background: right ? C.sand : C.deep, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${(distribution[i] / max) * 100}%`, background: right ? C.mustardDark : C.soft, borderRadius: u(6), transformOrigin: 'left', animation: 'qzBar .6s ease both' }} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// A team as somebody on the lists and on the podium
export const asPlayer = (t) => ({ ...t, avatar: TEAMS[t.id].emoji, color: TEAMS[t.id].color, bg: TEAMS[t.id].color });
const points = (n) => n.toLocaleString('sv-SE');

export function HostResults({ question, distribution, leaderboard, teams, mode, onNext, isLast, answer, unit, guesses }) {
  const list = guesses || [];
  // teams that have the same points share the place
  const top = teams ? teams.map(asPlayer) : mode === 'shared' ? ranked(leaderboard) : leaderboard;
  const star = teams && leaderboard[0]?.score > 0 ? leaderboard[0] : null;
  return (
    <>
      <Stage style={{ paddingBottom: u(4) }}>
        <div style={{ display: 'flex', gap: u(16), alignItems: 'center', marginBottom: u(14) }}>
          <h1 style={{ ...big, fontSize: fit(question.text, [[50, 38], [90, 30], [999, 25]]), lineHeight: 1.16 }}>{question.text}</h1>
          {question.double && <DoubleBadge size={u(20)} />}
        </div>
        <div className="qz-cols qz-top" style={{ gridTemplateColumns: `minmax(0,1fr) ${u(380)}`, gap: u(32) }}>
          {question.type === 'map' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: u(12), minWidth: 0 }}>
              <MapResults area={question.area} answer={answer} place={question.place} guesses={list} />
              <div className="qz-near" style={{ gap: u(10) }}>
                {list.slice(0, 3).map((g, i) => (
                  <GuessRow key={g.id} g={g} first={i === 0}>
                    <div style={{ minWidth: 0, fontSize: u(20), lineHeight: 1.2 }}>
                      <div style={oneLine}>{g.name}<TeamMark id={g.team} /></div>
                      <div style={{ fontWeight: 600 }}>{g.dist === 0 ? 'Mitt i prick!' : `${g.dist.toLocaleString('sv-SE')} km`}</div>
                    </div>
                  </GuessRow>
                ))}
              </div>
              {list.length === 0 && <p style={{ fontSize: u(22), textAlign: 'center', margin: 0 }}>Ingen hann sätta sin pin…</p>}
            </div>
          ) : question.type === 'order' ? (
            <OrderResults question={question} distribution={distribution} />
          ) : question.type === 'closest' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: u(9) }}>
              <div style={{ textAlign: 'center', marginBottom: u(8), animation: 'qzPop .5s ease both' }}>
                <div style={{ fontSize: u(24), fontWeight: 800, marginBottom: u(6) }}>Rätt svar</div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: u(14) }}><Flips text={answer} w={58} unit={u} />{unit && <span style={{ ...big, fontSize: u(34) }}>{unit}</span>}</div>
              </div>
              {list.slice(0, 5).map((g, i) => (
                <GuessRow key={g.id} g={g} first={i === 0} delay={i * 80}>
                  <span style={{ ...oneLine, flex: 1 }}>{g.name}<TeamMark id={g.team} /></span>
                  <span className="mono" style={{ whiteSpace: 'nowrap' }}>{guessText(g, unit)}</span>
                  <span className="mono" style={{ fontWeight: 600, fontSize: u(19), minWidth: u(110), textAlign: 'right', whiteSpace: 'nowrap' }}>{g.dist === 0 ? 'mitt i prick!' : `${g.dist} ifrån`}</span>
                </GuessRow>
              ))}
              {list.length === 0 && <p style={{ fontSize: u(22), textAlign: 'center', margin: 0 }}>Inga gissningar hann in…</p>}
            </div>
          ) : (
            <ChoiceResults question={question} distribution={distribution} />
          )}

          <div className="qz-scroll" style={{ background: C.mid, borderRadius: u(24), padding: `${u(18)} ${u(22)}`, maxHeight: u(teams ? 470 : 425) }}>
            <h2 style={{ ...big, margin: `0 0 ${u(8)}`, fontSize: u(28) }}>{mode === 'solo' ? 'Topplista' : 'Lagställning'}</h2>
            {top.map((p, i) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: u(10), padding: `${u(teams ? 2 : 8)} 0`, borderTop: i ? `1px solid ${C.ground}` : 'none', fontSize: u(22), fontWeight: 700 }}>
                <span className="mono" style={{ width: u(28), flex: 'none' }}>{p.rank || i + 1}</span>
                <Avatar avatar={p.avatar} initial={p.initial} color={p.color} bg={p.bg} size={u(32)} />
                <div style={{ flex: 1, minWidth: 0, lineHeight: 1.15 }}>
                  <div style={oneLine}>{p.name}</div>
                  {teams && <div className="mono" style={{ fontSize: u(16), fontWeight: 600, color: C.soft }}>+{points(p.points)}</div>}
                </div>
                {p.streak > 1 && <span title={`${p.streak} rätt i rad`} style={{ fontSize: u(18), whiteSpace: 'nowrap' }}>🔥{p.streak}</span>}
                <span className="mono" style={{ fontWeight: 800 }}>{points(p.score)}</span>
              </div>
            ))}
            {teams && teams.length === 1 && <p style={{ margin: `${u(8)} 0 0`, fontSize: u(18), fontWeight: 700, lineHeight: 1.3 }}>Bara ett lag har spelare. Byt lag på någon under 👥.</p>}
            {star && (
              <div style={{ marginTop: u(8), paddingTop: u(12), borderTop: `${u(3)} solid ${C.mustard}`, fontSize: u(19), fontWeight: 700 }}>
                <div style={{ marginBottom: u(6) }}>Bästa spelare just nu</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: u(10), fontSize: u(21) }}>
                  <Avatar avatar={star.avatar} initial={star.initial} color={star.color} size={u(32)} />
                  <span style={{ ...oneLine, flex: 1 }}>{star.name}<TeamMark id={star.team} /></span>
                  <span className="mono" style={{ fontWeight: 800 }}>{points(star.score)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </Stage>
      <Band className="qz-next" style={{ justifyContent: 'flex-end', paddingTop: u(8), paddingBottom: u(16) }}>
        <button onClick={onNext} style={{ ...button, fontSize: u(28), padding: `${u(11)} ${u(30)}` }}>{isLast ? 'Visa vinnaren' : 'Nästa fråga'}</button>
      </Band>
    </>
  );
}

export function HostWinner({ podium: list, more = [], best = [], mode, onRestart, onNewGame }) {
  const podium = mode === 'teams' ? list.map(asPlayer) : list;
  const first = podium[0];
  const winners = [...podium, ...more].filter((p) => p.rank === 1); // no ranks in solo
  const draw = winners.length > 1;
  const place = [
    { h: 206, bg: C.mustard, fg: C.ink },
    { h: 174, bg: C.blue, fg: '#fff' },
    { h: 150, bg: C.red, fg: '#fff' },
  ];
  const name = draw ? 'Delad seger!' : first ? first.name : '';
  const heading = draw ? name : first ? `${name} tog det!` : 'Spelet är slut';
  const d3 = useLook();
  // In the studio: third place, second place, the winner and then the sign
  const order = [1, 0, 2].filter((i) => podium[i]), wait = (i) => 0.3 + (podium.length - 1 - i) * 0.9, last = 0.3 + podium.length * 0.9;
  const show = (s, kind = 'qzShow') => ({ animation: `${kind} .5s ease ${s}s both` });
  const extra = best.length || more.length;
  return (
    <>
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', paddingTop: d3 ? u(extra ? 92 : 104) : 'var(--win-top)', gap: u(d3 ? 8 : 16) }}>
        {!d3 && <Arch r={820} step={80} unit={u} style={{ left: '50%', bottom: 'var(--win)', transform: 'translateX(-50%)' }} />}
        {d3 !== '3d' && Array.from({ length: 14 }).map((_, i) => (
          <span key={i} aria-hidden="true" style={{ position: 'absolute', top: -20, left: `${(i * 7) % 100}%`, width: u(12), height: u(20), background: SHAPES[i % 4].color, animation: `qzConfetti ${2 + (i % 5) * .4}s linear ${i * .15 + (d3 ? last : 0)}s infinite` }} />
        ))}
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: u(16) }}>
          <div className={d3 ? 'qz-lights' : undefined} data-3d="sign" data-from="up" data-delay={last}>
            <h1 style={{ ...big, fontSize: fit(name, [[8, 54], [12, 42], [999, 28]]), lineHeight: 1.1, textAlign: 'center', maxWidth: '96vw', ...(d3 ? show(last + 0.5) : show(.95, 'qzPop')) }}>{heading}</h1>
          </div>
          {first && !d3 && (
            <div style={{ display: 'flex', gap: u(14) }}>
              {(draw ? winners.slice(0, 3) : [first]).map((p) => (
                <div key={p.id} style={{ borderRadius: '50%', border: `${u(10)} solid ${C.cream}`, animation: 'qzPop .5s ease .8s both' }}>
                  <Avatar avatar={p.avatar} initial={p.initial} color={p.color} bg={p.bg} size={u(best.length || more.length ? 104 : 140)} />
                </div>
              ))}
            </div>
          )}
          {best.length > 0 && (
            <div style={{ ...card, display: 'flex', alignItems: 'center', gap: u(12), borderRadius: 999, padding: `${u(8)} ${u(22)} ${u(8)} ${u(10)}`, fontSize: u(23), fontWeight: 800, maxWidth: '96vw', ...show(d3 ? last + 1 : 1.2, 'qzPop') }}>
              {best.slice(0, 3).map((p) => <Avatar key={p.id} avatar={p.avatar} initial={p.initial} color={p.color} size={u(40)} />)}
              <span style={{ minWidth: 0, lineHeight: 1.2 }}>Kvällens bästa spelare: {best.slice(0, 3).map((p) => p.name).join(', ')}{best.length > 3 ? ` och ${best.length - 3} till` : ''}, {points(best[0].score)} poäng</span>
            </div>
          )}
          {more.length > 0 && <div style={{ ...card, borderRadius: u(20), padding: `${u(6)} ${u(18)}`, fontSize: u(21), fontWeight: 800, textAlign: 'center', maxWidth: '90vw', ...(d3 && show(last + 1)) }}>Också på plats {more[0].rank}: {more.map((p) => p.name).join(', ')}</div>}
        </div>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: u(12) }}>
          {order.map((i) => {
            const p = podium[i], s = place[p.rank ? p.rank - 1 : i], at = wait(i);
            const box = { width: u(300), height: u(s.h), color: s.fg, padding: `${u(18)} ${u(12)} 0`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: u(12) };
            const text = (
              <>
                <span style={{ ...big, ...(mode === 'solo' ? oneLine : { textAlign: 'center', overflowWrap: 'anywhere' }), maxWidth: '100%', fontSize: `max(12px, ${fit(p.name, mode === 'solo' ? [[8, 36], [12, 28], [999, 21]] : [[7, 36], [10, 28], [999, 21]])})`, lineHeight: 1.2, ...(d3 && show(at + 0.5)) }}>{p.rank || i + 1}. {p.name}</span>
                <span style={d3 ? show(at + 0.5) : undefined}><Flips text={p.score.toLocaleString('sv-SE')} label={`${p.score} poäng`} w={42} unit={u} /></span>
              </>
            );
            if (!d3) return <div key={p.id} className="qz-step" style={{ ...box, background: s.bg, borderRadius: `${u(18)} ${u(18)} 0 0`, ...show((2 - i) * .25, 'qzRise') }}>{text}</div>;
            const h = extra ? 132 : 168;
            return (
              <div key={p.id}>
                <div style={{ position: 'relative', height: u(h), zIndex: 1, marginBottom: u(-5) }}><Body p={p} h={h} mood={(p.rank || i + 1) === 1 ? 'glad' : undefined} delay={at + 0.6} /></div>
                <Block id={p.id} color={s.bg} data-deep="4" data-from="down" data-delay={at} style={{ ...box, '--wait': `${at}s` }}>{text}</Block>
              </div>
            );
          })}
        </div>
      </div>
      <Band className="qz-end" style={{ gap: u(14), paddingBottom: u(24) }}>
        <span style={{ ...big, fontSize: u(30), marginRight: 'auto' }}>{BRAND.name}</span>
        <button onClick={onNewGame} style={{ ...quiet, background: 'transparent', fontSize: u(22), padding: `${u(13)} ${u(24)}` }}>Nytt spel med nya spelare</button>
        <button onClick={onRestart} style={{ ...button, fontSize: u(28), padding: `${u(14)} ${u(30)}` }}>Spela igen</button>
      </Band>
    </>
  );
}

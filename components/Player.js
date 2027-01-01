'use client';
import { useState, useEffect, useRef } from 'react';
import { Arch, Avatar, DoubleBadge, Flips, Logo, Phone, Shape } from './ui';
import WorldMap, { Pin } from './WorldMap';
import { SHAPES, YES_NO } from '@/lib/game';
import { C, DISPLAY } from '@/lib/brand';
import { TEAMS } from '@/lib/teams';
import { getSocket } from '@/lib/socketClient';

const mainBtn = { border: 'none', cursor: 'pointer', background: C.mustard, color: C.ink, borderRadius: 16, padding: '15px 16px', fontSize: 21, fontFamily: DISPLAY, lineHeight: 1.2, boxShadow: `0 6px 0 ${C.mustardDark}` };
const title = { fontFamily: DISPLAY, fontWeight: 400, lineHeight: 1.15 };

const AVATAR_EMOJIS = ['😎', '🤖', '🦊', '🐸', '🦄', '🐼', '👻', '🐙', '🦁', '🐵', '🐧', '🍕', '⚡', '🔥'];

function downscalePhoto(file, cb) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const S = 96;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const m = Math.min(img.width, img.height);
    c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
    URL.revokeObjectURL(url);
    cb(c.toDataURL('image/jpeg', 0.75));
  };
  img.onerror = () => { URL.revokeObjectURL(url); cb(null); };
  img.src = url;
}

function AvatarPicker({ avatar, setAvatar, shared }) {
  const [open, setOpen] = useState(false);
  const fileRef = useRef(null);
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) downscalePhoto(f, (d) => { if (d) { setAvatar(d); setOpen(false); } });
  };
  return (
    <div style={{ background: C.mid, borderRadius: 16, overflow: 'hidden' }}>
      <button type="button" onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', color: C.cream, cursor: 'pointer', padding: '12px 16px', fontSize: 16, fontWeight: 600, fontFamily: 'inherit' }}>
        {avatar
          ? <Avatar avatar={avatar} size={28} />
          : <span style={{ width: 28, height: 28, borderRadius: '50%', background: C.ground, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>🙂</span>}
        <span style={{ flex: 1, textAlign: 'left' }}>{shared ? (avatar ? 'Er lagbild' : 'Välj lagbild') : avatar ? 'Din avatar' : 'Välj avatar'} <span style={{ color: C.soft, fontWeight: 500 }}>(valfritt)</span></span>
        <span style={{ fontSize: 12, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>▼</span>
      </button>
      {open && (
        <div style={{ padding: '2px 14px 14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 6 }}>
            {AVATAR_EMOJIS.map((e) => (
              <button type="button" key={e} onClick={() => { setAvatar(e); setOpen(false); }}
                style={{ border: avatar === e ? `2px solid ${C.mustard}` : '2px solid transparent', background: C.ground, borderRadius: 12, padding: '7px 0', fontSize: 20, cursor: 'pointer' }}>{e}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button type="button" onClick={() => fileRef.current && fileRef.current.click()}
              style={{ flex: 1, border: 'none', cursor: 'pointer', background: C.cream, color: C.ink, borderRadius: 12, padding: '11px 0', fontSize: 16, fontWeight: 600, fontFamily: 'inherit' }}>
              📷 {shared ? 'Ta en lagselfie' : 'Ta en selfie'}
            </button>
            {avatar && (
              <button type="button" onClick={() => setAvatar(null)}
                style={{ border: 'none', cursor: 'pointer', background: C.red, color: '#fff', borderRadius: 12, padding: '11px 14px', fontSize: 16, fontWeight: 600, fontFamily: 'inherit' }}>
                ✕ Ta bort
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="user" onChange={onFile} style={{ display: 'none' }} />
        </div>
      )}
    </div>
  );
}

const field = { width: '100%', padding: '16px 18px', borderRadius: 16, border: 'none', background: C.cream, color: C.ink, fontSize: 21, fontWeight: 800, textAlign: 'center' };

export function PlayerJoin({ onJoin, error, initialPin, initialName }) {
  const [pin, setPin] = useState(initialPin || '');
  const [name, setName] = useState(initialName || '');
  const [avatar, setAvatar] = useState(null);
  // One phone per team: then we ask for the team's name. Asked again when somebody
  // is about to write it, in case the host has changed the mode.
  const [shared, setShared] = useState(false);
  const code = pin.replace(/\s/g, '');
  const look = () => {
    if (code.length === 6) getSocket().emit('room:info', { pin: code }, (res) => setShared(!!res && res.mode === 'shared'));
    else setShared(false);
  };
  useEffect(look, [code]);
  const label = shared ? 'Lagets namn' : 'Ditt namn';
  useEffect(() => { if (initialPin) setPin(initialPin); }, [initialPin]);
  useEffect(() => { if (initialName) setName((n) => n || initialName); }, [initialName]);
  return (
    <Phone>
      <div className="qz-hero">
        <Arch r={284} step={24} style={{ left: '50%', transform: 'translate(-50%,-50%)' }} />
        <h1 style={{ position: 'relative', margin: 0, fontWeight: 400 }}><Logo size="var(--logo)" /></h1>
      </div>
      <form className="qz-join" onSubmit={(e) => { e.preventDefault(); onJoin(pin, name, avatar); }}>
        <div className="qz-in">
          <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" placeholder="Koden på skärmen" aria-label="Koden på skärmen"
            style={{ ...field, letterSpacing: pin ? '.12em' : 0 }} />
          <input value={name} onChange={(e) => setName(e.target.value)} onFocus={look} placeholder={label} aria-label={label} maxLength={18} style={field} />
        </div>
        {shared && !error && <p style={{ margin: 0, fontSize: 16, lineHeight: 1.35, textAlign: 'center' }}>Ni spelar i lag med en mobil. Bara en i laget går med.</p>}
        <AvatarPicker avatar={avatar} setAvatar={setAvatar} shared={shared} />
        {error && <div role="alert" style={{ background: C.red, color: '#fff', borderRadius: 12, padding: '10px 14px', fontSize: 16, fontWeight: 600, textAlign: 'center' }}>{error}</div>}
        <button type="submit" className="qz-press" style={{ ...mainBtn, fontSize: 24, padding: 18 }}>Gå med</button>
      </form>
    </Phone>
  );
}

const TeamTag = ({ team, size = 20 }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.45em', background: team.color, color: team.fg, borderRadius: 999, padding: '.45em 1em', fontSize: size, fontWeight: 800, lineHeight: 1.2 }}>
    <span aria-hidden="true">{team.emoji}</span>{team.name}
  </span>
);

export function PlayerTeams({ sizes, team, late, onPick }) {
  return (
    <Phone>
      <div className="qz-answer">
        <h1 style={{ ...title, fontSize: 28, margin: `4px 0 ${late ? 4 : 14}px`, textAlign: 'center' }}>Välj lag</h1>
        {late && <p style={{ fontSize: 17, lineHeight: 1.35, margin: '0 0 12px', textAlign: 'center' }}>Spelet är i gång. Du är med så snart du har valt.</p>}
        <div className="qz-teams">
          {sizes.map((n, i) => (
            <button key={i} className="qz-press" onClick={() => onPick(i)} aria-pressed={team === i}
              style={{ border: 'none', cursor: 'pointer', borderRadius: 20, padding: '8px 18px', background: TEAMS[i].color, color: TEAMS[i].fg, display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', outline: team === i ? `4px solid ${C.cream}` : 'none', outlineOffset: -4 }}>
              <span aria-hidden="true" style={{ fontSize: 34 }}>{TEAMS[i].emoji}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 20, fontWeight: 800, lineHeight: 1.15 }}>{TEAMS[i].name}</span>
              <span style={{ fontSize: 17, fontWeight: 700, whiteSpace: 'nowrap' }}>{n} med</span>
            </button>
          ))}
        </div>
        <button className="qz-press" onClick={() => onPick('random')} style={{ ...sendBtn, marginTop: 16 }}>🎲 Slumpa mig</button>
      </div>
    </Phone>
  );
}

export function PlayerWaiting({ name, avatar, we, team, title: heading, subtitle, onChangeTeam }) {
  return (
    <Phone>
      <div className="qz-middle">
        <div style={{ ...title, width: 132, height: 132, borderRadius: '50%', border: `8px solid ${C.cream}`, background: C.mustard, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 62, marginBottom: 24, animation: 'qzPop .5s ease both', overflow: 'hidden' }}>
          {avatar && avatar.startsWith('data:') ? <img src={avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : avatar || name?.[0]?.toUpperCase() || '✓'}
        </div>
        <h1 style={{ ...title, fontSize: 30, margin: '0 0 12px', overflowWrap: 'anywhere' }}>{heading || `${we ? 'Ni' : 'Du'} är med, ${name}!`}</h1>
        {team && <div style={{ marginBottom: 14 }}><TeamTag team={team} /></div>}
        <p style={{ fontSize: 18, lineHeight: 1.4, margin: 0 }}>{subtitle || 'Titta på storbilden, spelet börjar snart.'}</p>
        <div aria-hidden="true" style={{ marginTop: 28, display: 'flex', gap: 10 }}>
          {[0, 1, 2].map((i) => <span key={i} style={{ width: 18, height: 18, borderRadius: '50%', background: C.glow, border: '2px solid #FFF3D0', animation: `qzBlink 1.2s ${i * .2}s infinite` }} />)}
        </div>
        {onChangeTeam && <button onClick={onChangeTeam} style={{ marginTop: 26, border: `2px solid ${C.cream}`, background: 'transparent', color: C.cream, borderRadius: 999, padding: '11px 22px', fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>Byt lag</button>}
      </div>
    </Phone>
  );
}

export function PlayerPreview({ qIndex, total, double }) {
  return (
    <Phone>
      <div className="qz-middle" style={{ gap: 16 }}>
        <div style={{ fontSize: 20, fontWeight: 800 }}>Fråga {qIndex + 1} av {total}</div>
        {double && <DoubleBadge size={18} />}
        <h1 style={{ ...title, fontSize: 38, margin: 0 }}>Gör dig redo</h1>
        <p style={{ fontSize: 18, margin: 0 }}>Läs frågan på storbilden</p>
      </div>
    </Phone>
  );
}

function Header({ qLabel, timeLeft, double }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '0 6px 12px' }}>
      <span style={{ fontSize: 18, fontWeight: 800, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{qLabel}</span>
      {double && <DoubleBadge size={13} short />}
      <Flips text={String(timeLeft).padStart(2, '0')} label={`${timeLeft} sekunder kvar`} w={32} />
    </div>
  );
}

function Notice({ icon, heading, text }) {
  return (
    <div role="status" className="qz-middle" style={{ gap: 14 }}>
      <div aria-hidden="true" style={{ width: 96, height: 96, borderRadius: '50%', background: C.cream, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 44, fontWeight: 800 }}>{icon}</div>
      <h2 style={{ ...title, margin: 0, fontSize: 28 }}>{heading}</h2>
      <p style={{ margin: 0, fontSize: 17 }}>{text}</p>
    </div>
  );
}
const Paused = () => <Notice icon="⏸" heading="Pausad" text="Spelet fortsätter snart" />;
const Locked = ({ sending }) => (sending
  ? <Notice icon="…" heading="Skickar svar" text="Vänta kvar på den här skärmen" />
  : <Notice icon="✓" heading="Svar låst" text="Väntar på de andra spelarna" />);

const sendBtn = { ...mainBtn, width: '100%', margin: '12px 0 6px' };

// What the player has done but not sent. The view is rebuilt when the phone
// reconnects, and then the pin or the order must still be there.
let draft = { key: null, value: null };
function useDraft(key, initial) {
  const [value, setValue] = useState(() => (draft.key === key ? draft.value : initial));
  useEffect(() => { draft = { key, value }; }, [key, value]);
  return [value, setValue];
}

function MapAnswer({ qKey, area, onSubmit }) {
  const [place, setPlace] = useDraft(qKey, null);
  return (
    <>
      <WorldMap area={area} onPick={setPlace} label="Karta. Tryck för att sätta din pin, eller flytta den med piltangenterna."
        marks={place ? [{ key: 'min', ...place, node: <Pin size={38} /> }] : []} />
      <button className="qz-press" disabled={!place} onClick={() => onSubmit(place)} style={{ ...sendBtn, opacity: place ? 1 : .4 }}>
        {place ? 'Skicka svar' : 'Tryck på kartan'}
      </button>
    </>
  );
}

// Four rows of equal height. The one you hold follows the finger, the others make room.
function OrderAnswer({ qKey, choices, onSubmit }) {
  const [order, setOrder] = useDraft(qKey, choices.map((_, i) => i));
  const [drag, setDrag] = useState(null); // { item, id, grab, y }
  const list = useRef(null);
  const n = choices.length;
  const place = (item, to) => setOrder((o) => { const rest = o.filter((x) => x !== item); rest.splice(Math.max(0, Math.min(n - 1, to)), 0, item); return rest; });
  const at = (e) => { const r = list.current.getBoundingClientRect(); return { y: e.clientY - r.top, row: r.height / n }; };
  const down = (e, item) => {
    if (drag || e.button > 0 || e.target.closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { y, row } = at(e);
    setDrag({ item, id: e.pointerId, grab: y - order.indexOf(item) * row, y: order.indexOf(item) * row });
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { y, row } = at(e);
    const top = Math.max(0, Math.min((n - 1) * row, y - drag.grab));
    setDrag({ ...drag, y: top });
    place(drag.item, Math.round(top / row));
  };
  const up = (e) => { if (drag && e.pointerId === drag.id) setDrag(null); };
  const arrow = { width: 46, flex: 1, border: 'none', background: 'rgba(0,0,0,.18)', color: 'inherit', fontSize: 15, cursor: 'pointer', touchAction: 'manipulation' };
  const end = { textAlign: 'center', fontSize: 17, fontWeight: 800 };
  return (
    <>
      <div className="qz-tall" style={{ ...end, paddingBottom: 8 }}>Först</div>
      <div ref={list} style={{ flex: 1, position: 'relative', minHeight: 150 }}>
        {choices.map((text, item) => {
          const pos = order.indexOf(item), held = drag && drag.item === item;
          return (
            <div key={item} onPointerDown={(e) => down(e, item)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              style={{ position: 'absolute', left: 0, right: 0, top: held ? drag.y : `${(pos * 100) / n}%`, height: `${100 / n}%`, padding: '4px 0', zIndex: held ? 2 : 1, touchAction: 'none', cursor: held ? 'grabbing' : 'grab', userSelect: 'none', WebkitUserSelect: 'none', transition: held ? 'none' : 'top .18s ease' }}>
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', gap: 12, paddingLeft: 14, borderRadius: 18, overflow: 'hidden', background: SHAPES[item].color, color: SHAPES[item].fg, boxShadow: held ? '0 12px 26px rgba(0,0,0,.55)' : 'none', transform: held ? 'scale(1.03)' : 'none' }}>
                <span className="mono" style={{ fontSize: 22, fontWeight: 800 }}>{pos + 1}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: text.length > 30 ? 16 : 19, fontWeight: 800, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{text}</span>
                <span className="qz-arrows">
                  <button aria-label={`Flytta upp ${text}`} disabled={pos === 0} onClick={() => place(item, pos - 1)} style={{ ...arrow, opacity: pos === 0 ? .35 : 1 }}>▲</button>
                  <button aria-label={`Flytta ner ${text}`} disabled={pos === n - 1} onClick={() => place(item, pos + 1)} style={{ ...arrow, opacity: pos === n - 1 ? .35 : 1 }}>▼</button>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="qz-tall" style={{ ...end, paddingTop: 8 }}>Sist</div>
      <button className="qz-press" onClick={() => onSubmit(order)} style={sendBtn}>Skicka svar</button>
    </>
  );
}

export function PlayerAnswer({ qKey, qLabel, timeLeft, locked, sending, paused, type, choiceCount, choices, min, max, unit, area, double, onSubmit }) {
  const [sel, setSel] = useState([]);
  const [guess, setGuess] = useState(null);
  useEffect(() => { setSel([]); setGuess(null); }, [qLabel]);

  if (type === 'map' || type === 'order') {
    // hidden, not removed, while paused: what you have done so far stays
    const away = paused || locked || sending;
    return (
      <Phone>
        <div className="qz-answer">
          <Header qLabel={qLabel} timeLeft={timeLeft} double={double} />
          {paused ? <Paused /> : (locked || sending) ? <Locked sending={!locked} /> : null}
          <div style={{ flex: 1, minHeight: 0, display: away ? 'none' : 'flex', flexDirection: 'column' }}>
            {type === 'map' ? <MapAnswer key={qKey} qKey={qKey} area={area} onSubmit={onSubmit} /> : <OrderAnswer key={qKey} qKey={qKey} choices={choices} onSubmit={onSubmit} />}
          </div>
          <div className="qz-tall" style={{ textAlign: 'center', fontSize: 15, color: C.soft, paddingTop: 10 }}>
            {type === 'map' ? 'Dra för att flytta kartan, nyp eller tryck + för att zooma' : 'Dra i rutorna eller använd pilarna'}
          </div>
        </div>
      </Phone>
    );
  }

  if (type === 'closest') {
    const lo = Number(min) || 0, hi = Number(max) || 100;
    const val = guess == null ? Math.round((lo + hi) / 2) : guess;
    const step = (d) => setGuess(Math.max(lo, Math.min(hi, val + d)));
    const nudge = { border: 'none', cursor: 'pointer', borderRadius: 16, background: C.cream, color: C.ink, fontSize: 28, fontWeight: 800, width: 62, flex: 'none' };
    return (
      <Phone>
        <div className="qz-answer">
          <Header qLabel={qLabel} timeLeft={timeLeft} double={double} />
          {paused ? <Paused /> : (locked || sending) ? <Locked sending={!locked} /> : (
            <div className="qz-guess">
              <div className="qz-guess-value">
                <div className="qz-tall" style={{ fontSize: 18, fontWeight: 800 }}>Närmast vinner</div>
                <Flips text={val} w={Math.min(60, 300 / String(val).length)} unit={(n) => `calc(var(--flip) * ${n})`} />
                {unit && <div style={{ ...title, fontSize: 24 }}>{unit}</div>}
              </div>
              <input type="range" aria-label="Din gissning" min={lo} max={hi} step={1} value={val} onChange={(e) => setGuess(Number(e.target.value))}
                style={{ width: '100%', accentColor: C.mustard, height: 40 }} />
              <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 17, fontWeight: 700 }}>
                <span>{lo}</span><span>{hi}</span>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="qz-press" aria-label="Minska med ett" style={nudge} onClick={() => step(-1)}>−</button>
                <button className="qz-press" onClick={() => onSubmit(val)} style={{ ...mainBtn, flex: 1 }}>Skicka svar</button>
                <button className="qz-press" aria-label="Öka med ett" style={nudge} onClick={() => step(1)}>+</button>
              </div>
            </div>
          )}
          <div className="qz-tall" style={{ textAlign: 'center', fontSize: 15, color: C.soft, paddingTop: 10 }}>
            Dra i reglaget eller finjustera med − och +
          </div>
        </div>
      </Phone>
    );
  }

  if (type === 'truefalse') {
    return (
      <Phone>
        <div className="qz-answer">
          <Header qLabel={qLabel} timeLeft={timeLeft} double={double} />
          {paused ? <Paused /> : (locked || sending) ? <Locked sending={!locked} /> : (
            <div style={{ flex: 1, display: 'grid', gridTemplateRows: '1fr 1fr', gap: 12 }}>
              {[0, 1].map((i) => (
                <button key={i} onClick={() => onSubmit(i)} className="qz-press"
                  style={{ ...title, border: 'none', cursor: 'pointer', borderRadius: 28, marginBottom: 12, background: YES_NO[i].color, color: YES_NO[i].fg, boxShadow: `0 12px 0 ${YES_NO[i].edge}`, fontSize: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, animation: 'qzRise .3s ease both', animationDelay: `${i * 60}ms` }}>
                  <span aria-hidden="true" style={{ fontFamily: 'Figtree, sans-serif', fontWeight: 800, fontSize: 42 }}>{YES_NO[i].mark}</span>{(choices && choices[i]) || (i === 0 ? 'Sant' : 'Falskt')}
                </button>
              ))}
            </div>
          )}
        </div>
      </Phone>
    );
  }

  const multi = type === 'multi';
  const n = choiceCount || 4;
  const toggle = (i) => setSel((s) => s.includes(i) ? s.filter((x) => x !== i) : [...s, i]);
  return (
    <Phone>
      <div className="qz-answer">
        <Header qLabel={qLabel} timeLeft={timeLeft} double={double} />
        {paused ? <Paused /> : (locked || sending) ? <Locked sending={!locked} /> : (
          <>
            <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: `repeat(${Math.ceil(n / 2)}, minmax(var(--buzz), 1fr))`, background: C.mid, borderRadius: 40, padding: '6px 4px' }}>
              {Array.from({ length: n }).map((_, i) => {
                const on = sel.includes(i);
                return (
                  <button key={i} onClick={() => (multi ? toggle(i) : onSubmit(i))} className="qz-buzz" aria-label={SHAPES[i].label} aria-pressed={multi ? on : undefined}
                    style={{ '--edge': SHAPES[i].edge, animation: 'qzRise .3s ease both', animationDelay: `${i * 40}ms` }}>
                    <span style={{ background: SHAPES[i].color, outline: on ? `5px solid ${C.cream}` : 'none', outlineOffset: 5 }}>
                      <Shape index={i} size="56%" />
                      {on && <span aria-hidden="true" style={{ position: 'absolute', top: -4, right: -4, width: 40, height: 40, borderRadius: '50%', background: C.ink, color: C.cream, border: `3px solid ${C.cream}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800 }}>✓</span>}
                    </span>
                  </button>
                );
              })}
            </div>
            {multi && (
              <button onClick={() => sel.length && onSubmit(sel)} disabled={!sel.length} className="qz-press" style={{ ...sendBtn, opacity: sel.length ? 1 : 0.5 }}>
                {sel.length ? `Skicka svar (${sel.length})` : 'Välj minst ett svar'}
              </button>
            )}
          </>
        )}
        <div className="qz-tall" style={{ textAlign: 'center', fontSize: 15, color: C.soft, paddingTop: 10 }}>
          {multi ? 'Välj alla rätta och skicka' : 'Tryck på formen som matchar skärmen'}
        </div>
      </div>
    </Phone>
  );
}

export function PlayerFeedback({ correct, points, bonus, streak, double, score, rank, guess, answer, dist, unit, type, place, team, we }) {
  const you = we ? 'Ni' : 'Du';
  const isClosest = guess != null;
  const isMap = type === 'map';
  const near = isClosest && !correct; // points without being the closest: neither right nor wrong
  const [bg, fg] = near ? [C.blue, '#fff'] : correct ? [C.mustard, C.ink] : [C.red, '#fff'];
  const box = (label, value) => (
    <div style={{ minWidth: 96 }}>
      <div style={{ fontSize: 16, fontWeight: 700 }}>{label}</div>
      <div style={{ ...title, fontSize: 28 }}>{value}</div>
    </div>
  );
  return (
    <Phone bg={bg} fg={fg}>
      <div className="qz-middle qz-result">
        <div>
        <div aria-hidden="true" style={{ width: 116, height: 116, flex: 'none', borderRadius: '50%', background: C.cream, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 62, fontWeight: 900, marginBottom: 8, animation: 'qzPop .5s ease both' }}>{near ? '📍' : correct ? (isClosest ? '🎯' : '✓') : '✕'}</div>
        <h1 style={{ ...title, fontSize: 40, margin: 0 }}>{correct ? (isClosest ? 'Närmast!' : 'Rätt!') : near ? 'Inte närmast' : 'Tyvärr'}</h1>
        {isClosest && isMap && (
          <div style={{ fontSize: 18, lineHeight: 1.4 }}>
            {dist > 0 ? <>{you} var <strong>{dist.toLocaleString('sv-SE')} km</strong> ifrån</> : 'Mitt i prick!'}{place ? <><br />{place}</> : null}
          </div>
        )}
        {isClosest && !isMap && (
          <div style={{ fontSize: 18, lineHeight: 1.4 }}>
            Rätt svar: <strong>{answer}{unit ? ` ${unit}` : ''}</strong><br />{you} svarade {guess}{dist > 0 ? `, ${dist} ifrån` : ', mitt i prick!'}
          </div>
        )}
        </div>
        <div>
        <div style={{ ...title, fontSize: 50, animation: 'qzRise .4s ease .12s both' }}>{`+${points || 0}`}</div>
        {correct && (bonus > 0 || double) && (
          <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.5 }}>
            {streak > 1 && <div style={{ animation: 'qzWiggle .55s ease .5s both' }}>🔥 {streak} i rad, +{bonus} bonus</div>}
            {double && <div>×2 dubbla poäng</div>}
          </div>
        )}
        {team && <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.45 }}>Du har {Number(score || 0).toLocaleString('sv-SE')} poäng<br />Laget fick +{team.points.toLocaleString('sv-SE')} i snitt</div>}
        <div style={{ background: C.cream, color: C.ink, borderRadius: 20, padding: '14px 22px', display: 'flex', gap: 14, marginTop: 6 }}>
          {box(team ? `${TEAMS[team.id].emoji} Lagets poäng` : 'Poäng', Number((team || { score }).score || 0).toLocaleString('sv-SE'))}
          <div style={{ width: 2, background: C.sand }} />
          {box(team ? 'Lagets plats' : 'Placering', team ? team.rank : rank)}
        </div>
        <p style={{ margin: '10px 0 0', fontSize: 17 }}>Väntar på nästa fråga</p>
        </div>
      </div>
    </Phone>
  );
}

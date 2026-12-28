'use client';
import { useState, useEffect, useRef } from 'react';
import { Phone, Shape, Avatar } from './ui';
import WorldMap, { Pin } from './WorldMap';
import { SHAPES } from '@/lib/game';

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

function AvatarPicker({ avatar, setAvatar }) {
  const [open, setOpen] = useState(false);
  const fileRef = useRef(null);
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) downscalePhoto(f, (d) => { if (d) { setAvatar(d); setOpen(false); } });
  };
  return (
    <div style={{ background: 'rgba(255,255,255,.06)', borderRadius: 16, overflow: 'hidden' }}>
      <button onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', color: '#fff', cursor: 'pointer', padding: '12px 16px', fontSize: 14, fontWeight: 600, fontFamily: 'inherit' }}>
        {avatar
          ? <Avatar avatar={avatar} size={28} />
          : <span style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(255,255,255,.12)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}>🙂</span>}
        <span style={{ flex: 1, textAlign: 'left', opacity: .85 }}>{avatar ? 'Din avatar' : 'Välj avatar'} <span style={{ opacity: .5, fontWeight: 400 }}>(valfritt)</span></span>
        <span style={{ opacity: .6, fontSize: 12, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>▼</span>
      </button>
      {open && (
        <div style={{ padding: '2px 14px 14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 6 }}>
            {AVATAR_EMOJIS.map((e) => (
              <button key={e} onClick={() => { setAvatar(e); setOpen(false); }}
                style={{ border: avatar === e ? '2px solid #00FFD1' : '2px solid transparent', background: 'rgba(255,255,255,.1)', borderRadius: 12, padding: '7px 0', fontSize: 20, cursor: 'pointer' }}>{e}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button onClick={() => fileRef.current && fileRef.current.click()}
              style={{ flex: 1, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,.12)', color: '#fff', borderRadius: 12, padding: '10px 0', fontSize: 14, fontWeight: 600, fontFamily: 'inherit' }}>
              📷 Ta en selfie
            </button>
            {avatar && (
              <button onClick={() => setAvatar(null)}
                style={{ border: 'none', cursor: 'pointer', background: 'rgba(239,83,80,.2)', color: '#ff8a87', borderRadius: 12, padding: '10px 14px', fontSize: 14, fontWeight: 600, fontFamily: 'inherit' }}>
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

export function PlayerJoin({ onJoin, error, initialPin }) {
  const [pin, setPin] = useState(initialPin || '');
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(null);
  useEffect(() => { if (initialPin) setPin(initialPin); }, [initialPin]);
  return (
    <Phone bg="#101010">
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '40px 26px', color: '#fff', gap: 18 }}>
        <div style={{ textAlign: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: '-.02em' }}>Mild Quiz</div>
          <div className="mono" style={{ fontSize: 11, color: '#00FFD1', letterSpacing: '.14em', textTransform: 'uppercase', marginTop: 4 }}>Häng med på storbilden</div>
        </div>
        <div className="qz-in">
          <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" placeholder="Spel-PIN"
            style={{ width: '100%', padding: '16px 18px', borderRadius: 16, border: 'none', fontSize: 20, fontWeight: 700, letterSpacing: '.12em', textAlign: 'center', marginBottom: 12 }} />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Smeknamn" maxLength={18}
            style={{ width: '100%', padding: '16px 18px', borderRadius: 16, border: 'none', fontSize: 18, fontWeight: 600, textAlign: 'center' }} />
        </div>
        <AvatarPicker avatar={avatar} setAvatar={setAvatar} />
        {error && <div style={{ background: 'rgba(239,83,80,.15)', color: '#ff8a87', borderRadius: 12, padding: '10px 14px', fontSize: 14, textAlign: 'center' }}>{error}</div>}
        <button onClick={() => onJoin(pin, name, avatar)}
          style={{ marginTop: 4, border: 'none', cursor: 'pointer', background: 'linear-gradient(180deg,#00C9AC,#00A58F)', color: '#04211c', borderRadius: 16, padding: 18, fontSize: 19, fontWeight: 800 }}>
          Gå med →
        </button>
      </div>
    </Phone>
  );
}

export function PlayerWaiting({ name, avatar, title, subtitle }) {
  return (
    <Phone bg="#101010">
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 30, color: '#fff', textAlign: 'center' }}>
        <div style={{ width: 90, height: 90, borderRadius: '50%', background: 'linear-gradient(158deg,#00C9AC,#00997F)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 38, fontWeight: 900, marginBottom: 22, animation: 'qzPop .5s ease both', overflow: 'hidden' }}>
          {avatar && avatar.startsWith('data:') ? <img src={avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : avatar || name?.[0]?.toUpperCase() || '✓'}
        </div>
        <h1 style={{ fontSize: 28, fontWeight: 900, margin: '0 0 8px' }}>{title || `Du är med, ${name}!`}</h1>
        <p style={{ opacity: .75, fontSize: 15 }}>{subtitle || 'Titta på storbilden — spelet börjar snart.'}</p>
        <div className="mono" style={{ marginTop: 24, display: 'flex', gap: 6 }}>
          {[0, 1, 2].map((i) => <span key={i} style={{ width: 8, height: 8, borderRadius: '50%', background: '#00FFD1', animation: `qzBlink 1.2s ${i * .2}s infinite` }} />)}
        </div>
      </div>
    </Phone>
  );
}

export function PlayerPreview({ qIndex, total, double }) {
  return (
    <Phone bg="#101010">
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 30, color: '#fff', textAlign: 'center' }}>
        <div className="mono" style={{ fontSize: 12, letterSpacing: '.16em', textTransform: 'uppercase', color: '#00FFD1' }}>Fråga {qIndex + 1} / {total}</div>
        {double && <div className="mono" style={{ marginTop: 14, fontSize: 12, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#3a2600', background: '#FFAE38', padding: '6px 12px', borderRadius: 999 }}>×2 Dubbla poäng</div>}
        <h1 style={{ fontSize: 26, fontWeight: 900, margin: '20px 0 8px' }}>Gör dig redo</h1>
        <p style={{ opacity: .75, fontSize: 15 }}>Läs frågan på storbilden…</p>
      </div>
    </Phone>
  );
}

function Header({ qLabel, timeLeft, double }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px 14px' }}>
      <span className="mono" style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: '#7C7C7C' }}>{qLabel}{double ? ' · ×2' : ''}</span>
      <span className="mono" style={{ fontSize: 13, fontWeight: 700, color: '#00FFD1' }}>⏱ {timeLeft}s</span>
    </div>
  );
}

function Paused() {
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#fff', textAlign: 'center', gap: 14 }}>
      <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(255,255,255,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36 }}>⏸</div>
      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Pausad</h2>
      <p className="mono" style={{ color: '#7C7C7C', fontSize: 12 }}>Värden har pausat spelet…</p>
    </div>
  );
}
function Locked({ sending }) {
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#fff', textAlign: 'center', gap: 14 }}>
      <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(0,255,209,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36 }}>{sending ? '…' : '✓'}</div>
      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>{sending ? 'Skickar svar…' : 'Svar låst'}</h2>
      <p className="mono" style={{ color: '#7C7C7C', fontSize: 12 }}>{sending ? 'Vänta kvar på den här skärmen' : 'Väntar på de andra spelarna…'}</p>
    </div>
  );
}

const sendBtn = { width: '100%', marginTop: 12, border: 'none', cursor: 'pointer', background: 'linear-gradient(180deg,#00C9AC,#00A58F)', color: '#04211c', borderRadius: 16, padding: 16, fontSize: 18, fontWeight: 800 };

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
        {place ? 'Skicka svar →' : 'Tryck på kartan'}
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
  const end = { textAlign: 'center', fontSize: 12, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#00FFD1' };
  return (
    <>
      <div className="mono qz-tall" style={{ ...end, paddingBottom: 8 }}>Först</div>
      <div ref={list} style={{ flex: 1, position: 'relative', minHeight: 150 }}>
        {choices.map((text, item) => {
          const pos = order.indexOf(item), held = drag && drag.item === item;
          return (
            <div key={item} onPointerDown={(e) => down(e, item)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              style={{ position: 'absolute', left: 0, right: 0, top: held ? drag.y : `${(pos * 100) / n}%`, height: `${100 / n}%`, padding: '4px 0', zIndex: held ? 2 : 1, touchAction: 'none', cursor: held ? 'grabbing' : 'grab', userSelect: 'none', WebkitUserSelect: 'none', transition: held ? 'none' : 'top .18s ease' }}>
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', gap: 12, paddingLeft: 14, borderRadius: 18, overflow: 'hidden', background: SHAPES[item].color, color: SHAPES[item].dark ? '#3a2600' : '#fff', boxShadow: held ? '0 12px 26px rgba(0,0,0,.55)' : 'none', transform: held ? 'scale(1.03)' : 'none' }}>
                <span className="mono" style={{ fontSize: 20, fontWeight: 700, opacity: .85 }}>{pos + 1}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: text.length > 40 ? 14 : 18, fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{text}</span>
                <span className="qz-arrows">
                  <button aria-label={`Flytta upp ${text}`} disabled={pos === 0} onClick={() => place(item, pos - 1)} style={{ ...arrow, opacity: pos === 0 ? .35 : 1 }}>▲</button>
                  <button aria-label={`Flytta ner ${text}`} disabled={pos === n - 1} onClick={() => place(item, pos + 1)} style={{ ...arrow, opacity: pos === n - 1 ? .35 : 1 }}>▼</button>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mono qz-tall" style={{ ...end, paddingTop: 8 }}>Sist</div>
      <button className="qz-press" onClick={() => onSubmit(order)} style={sendBtn}>Skicka svar →</button>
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
          <div className="mono qz-tall" style={{ textAlign: 'center', fontSize: 11, color: '#8C8C8C', paddingTop: 12 }}>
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
    const nudge = { border: 'none', cursor: 'pointer', borderRadius: 16, background: 'rgba(255,255,255,.12)', color: '#fff', fontSize: 26, fontWeight: 800, width: 62, height: 54, flex: 'none' };
    return (
      <Phone>
        <div className="qz-answer">
          <Header qLabel={qLabel} timeLeft={timeLeft} double={double} />
          {paused ? <Paused /> : (locked || sending) ? <Locked sending={!locked} /> : (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16, color: '#fff' }}>
              <div style={{ textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: 52, fontWeight: 700, lineHeight: 1 }}>{val}{unit ? <span style={{ fontSize: 20, opacity: .7 }}> {unit}</span> : null}</div>
                <div className="mono" style={{ fontSize: 11, color: '#7C7C7C', letterSpacing: '.12em', textTransform: 'uppercase', marginTop: 8 }}>Närmast vinner</div>
              </div>
              <input type="range" min={lo} max={hi} step={1} value={val} onChange={(e) => setGuess(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#00C9AC', height: 32 }} />
              <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#7C7C7C' }}>
                <span>{lo}</span><span>{hi}</span>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="qz-press" style={nudge} onClick={() => step(-1)}>−</button>
                <button className="qz-press" onClick={() => onSubmit(val)}
                  style={{ flex: 1, border: 'none', cursor: 'pointer', background: 'linear-gradient(180deg,#00C9AC,#00A58F)', color: '#04211c', borderRadius: 16, fontSize: 18, fontWeight: 800 }}>
                  Skicka svar →
                </button>
                <button className="qz-press" style={nudge} onClick={() => step(1)}>+</button>
              </div>
            </div>
          )}
          <div className="mono" style={{ textAlign: 'center', fontSize: 11, color: '#5C5C5C', paddingTop: 12 }}>
            Dra i reglaget eller finjustera med − / +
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
                  style={{ border: 'none', cursor: 'pointer', borderRadius: 22, background: i === 0 ? '#00BFA5' : '#EF5350', color: '#fff', fontSize: 30, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, animation: 'qzRise .3s ease both', animationDelay: `${i * 60}ms` }}>
                  <span style={{ fontSize: 34 }}>{i === 0 ? '✓' : '✕'}</span>{(choices && choices[i]) || (i === 0 ? 'Sant' : 'Falskt')}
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
            <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gap: 12 }}>
              {Array.from({ length: n }).map((_, i) => {
                const on = sel.includes(i);
                return (
                  <button key={i} onClick={() => (multi ? toggle(i) : onSubmit(i))} className="qz-press"
                    style={{ border: multi && on ? '4px solid #fff' : '4px solid transparent', cursor: 'pointer', borderRadius: 22, background: SHAPES[i].color, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', opacity: multi && !on ? 0.82 : 1, animation: 'qzRise .3s ease both', animationDelay: `${i * 40}ms` }}>
                    <Shape index={i} size={56} />
                    {multi && on && <span style={{ position: 'absolute', top: 8, right: 10, fontSize: 18, color: '#fff' }}>✓</span>}
                  </button>
                );
              })}
            </div>
            {multi && (
              <button onClick={() => sel.length && onSubmit(sel)} disabled={!sel.length} className="qz-press"
                style={{ marginTop: 12, border: 'none', cursor: 'pointer', background: '#00BFA5', color: '#04211c', borderRadius: 16, padding: 16, fontSize: 17, fontWeight: 800, opacity: sel.length ? 1 : 0.4 }}>
                Skicka svar ({sel.length})
              </button>
            )}
          </>
        )}
        <div className="mono" style={{ textAlign: 'center', fontSize: 11, color: '#5C5C5C', paddingTop: 12 }}>
          {multi ? 'Välj alla rätta och skicka' : 'Tryck på formen som matchar skärmen'}
        </div>
      </div>
    </Phone>
  );
}

export function PlayerFeedback({ correct, points, bonus, streak, double, score, rank, guess, answer, dist, unit, type, place }) {
  const isClosest = guess != null;
  const isMap = type === 'map';
  const near = isClosest && !correct; // points without being the closest: neither right nor wrong
  const bg = near ? 'linear-gradient(160deg,#3F7FC4,#2A5C96)' : correct ? 'linear-gradient(160deg,#00C9AC,#00997F)' : 'linear-gradient(160deg,#EF5350,#C62828)';
  return (
    <Phone bg={bg}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '40px 30px', color: '#fff' }}>
        <div style={{ width: 100, height: 100, borderRadius: '50%', background: 'rgba(255,255,255,.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 52, fontWeight: 900, marginBottom: 20, animation: 'qzPop .5s ease both' }}>{near ? '📍' : correct ? (isClosest ? '🎯' : '✓') : '✕'}</div>
        <h1 style={{ fontSize: 36, fontWeight: 900, letterSpacing: '-.03em', margin: '0 0 6px' }}>{correct ? (isClosest ? 'Närmast!' : 'Rätt!') : near ? 'Inte närmast' : 'Tyvärr'}</h1>
        {isClosest && isMap && (
          <div className="mono" style={{ fontSize: 14, marginBottom: 6 }}>
            {dist > 0 ? <>Du var <strong>{dist.toLocaleString('sv-SE')} km</strong> ifrån</> : 'Mitt i prick!'}{place ? <><br />{place}</> : null}
          </div>
        )}
        {isClosest && !isMap && (
          <div className="mono" style={{ fontSize: 13, opacity: .95, marginBottom: 6 }}>
            Rätt svar: <strong>{answer}{unit ? ` ${unit}` : ''}</strong> · Du: {guess}{dist > 0 ? ` (${dist} ifrån)` : ' — mitt i prick!'}
          </div>
        )}
        <div className="mono" style={{ fontSize: 42, fontWeight: 700, marginBottom: 8, animation: 'qzRise .4s ease .12s both' }}>{`+${points || 0}`}</div>
        {correct && (bonus > 0 || double) && (
          <div className="mono" style={{ fontSize: 12, opacity: .95, marginBottom: 18 }}>
            {streak > 1 && <span style={{ display: 'inline-block', animation: 'qzWiggle .55s ease .5s both' }}>🔥 {streak} i rad · +{bonus} bonus</span>}{streak > 1 && double && ' · '}{double && <span>×2 dubbla poäng</span>}
          </div>
        )}
        <div style={{ background: 'rgba(0,0,0,.18)', borderRadius: 18, padding: '16px 26px', display: 'flex', gap: 30, marginTop: 6 }}>
          <div>
            <div className="mono" style={{ fontSize: 10, letterSpacing: '.14em', textTransform: 'uppercase', opacity: .8 }}>Poäng</div>
            <div style={{ fontSize: 24, fontWeight: 800 }}>{score}</div>
          </div>
          <div style={{ width: 1, background: 'rgba(255,255,255,.25)' }} />
          <div>
            <div className="mono" style={{ fontSize: 10, letterSpacing: '.14em', textTransform: 'uppercase', opacity: .8 }}>Placering</div>
            <div style={{ fontSize: 24, fontWeight: 800 }}>{rank}</div>
          </div>
        </div>
        <p style={{ marginTop: 22, fontSize: 15, opacity: .9 }}>Väntar på nästa fråga…</p>
      </div>
    </Phone>
  );
}

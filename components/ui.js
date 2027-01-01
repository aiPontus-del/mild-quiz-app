'use client';
import { useState, useEffect, useRef } from 'react';
import { Sound } from '@/lib/sound';
import { SHAPES } from '@/lib/game';
import { BRAND, C, DISPLAY } from '@/lib/brand';

// A length on the host screen: pixels in the 1280 x 720 drawing, see .qz-host.
export const u = (n) => `calc(var(--u) * ${n})`;
const css = (v) => (typeof v === 'number' ? `${v}px` : v);

export function Shape({ index, size = 40 }) {
  const s = SHAPES[index];
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" fill={s.fg} style={{ width: size, height: size, flex: 'none', display: 'block' }}>
      {s.name === 'bolt' && <polygon points="58,6 22,56 44,56 40,94 78,40 54,40" />}
      {s.name === 'star' && <polygon points="50,8 61,38 93,38 67,57 76,88 50,70 24,88 33,57 7,38 39,38" />}
      {s.name === 'heart' && <path d="M50 88 C20 62 8 44 8 30 C8 16 19 8 31 8 C39 8 46 12 50 19 C54 12 61 8 69 8 C81 8 92 16 92 30 C92 44 80 62 50 88 Z" />}
      {s.name === 'hexagon' && <polygon points="50,6 88,28 88,72 50,94 12,72 12,28" />}
    </svg>
  );
}

// The name in two rows with & in a circle. size is the height of the letters.
export function Logo({ size = 52 }) {
  const n = (k) => `calc(${css(size)} * ${k})`;
  return (
    <span role="img" aria-label={BRAND.name} style={{ display: 'inline-flex', flexDirection: 'column', fontFamily: DISPLAY, lineHeight: 1, color: C.cream }}>
      <span aria-hidden="true" style={{ fontSize: n(1.22) }}>{BRAND.first}</span>
      <span aria-hidden="true" style={{ display: 'flex', alignItems: 'center', gap: n(0.14), marginTop: n(0.08), fontSize: size }}>
        <span style={{ width: n(0.96), height: n(0.96), borderRadius: '50%', background: C.mustard, color: C.ink, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ fontSize: n(0.6) }}>&amp;</span></span>
        {BRAND.second}
      </span>
    </span>
  );
}

// The studio arch: rings with the same centre. r is the outer radius, step the width of a ring.
export function Arch({ r, step, inner = C.mid, unit = (n) => n, style }) {
  return (
    <div className="qz-arch" aria-hidden="true" style={{ position: 'absolute', width: unit(r * 2), height: unit(r * 2), ...style }}>
      {[C.red, C.mustard, C.cream, inner].map((color, i) => (
        <div key={color} style={{ position: 'absolute', inset: unit(i * step), borderRadius: '50%', background: color }} />
      ))}
    </div>
  );
}

// Numbers on flip cards, like an old scoreboard. w is the width of a card.
export function Flips({ text, w, label, unit = (n) => n }) {
  return (
    <span role="img" aria-label={label || String(text)} style={{ display: 'inline-flex', gap: unit(w * 0.09) }}>
      {String(text).split('').map((ch, i) => (ch.trim() ? (
        <span key={i} aria-hidden="true" style={{ width: unit(w), height: unit(w * 1.5), borderRadius: unit(w * 0.15), background: `linear-gradient(${C.cream} 49%,${C.ink} 49%,${C.ink} 51%,${C.sand} 51%)`, color: C.ink, fontFamily: DISPLAY, fontSize: unit(w * 0.94), lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{ch}</span>
      ) : <span key={i} style={{ width: unit(w * 0.22) }} />))}
    </span>
  );
}

// A drawn phone on large screens. On a real phone it fills the screen (globals.css).
export function Phone({ children, bg = C.ground, fg = C.cream }) {
  return (
    <div className="qz-phone">
      <div className="qz-phone-screen" style={{ background: bg, color: fg }}>
        {children}
      </div>
    </div>
  );
}

// bg: behind the emoji, used for the teams' colours
export function Avatar({ avatar, initial, color, bg, size = 26 }) {
  const base = { width: size, height: size, borderRadius: '50%', flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };
  const font = (k) => `calc(${css(size)} * ${k})`;
  if (avatar && avatar.startsWith('data:')) return <img src={avatar} alt="" style={{ ...base, objectFit: 'cover' }} />;
  if (avatar) return <span style={{ ...base, fontSize: font(0.62), background: bg || C.sand }}>{avatar}</span>;
  return <span style={{ ...base, color: '#fff', fontSize: font(0.5), fontWeight: 800, background: color }}>{initial}</span>;
}

// short: only ×2 on narrow phones, so that there is room for the question number and the name
export function DoubleBadge({ size = 16, short }) {
  return (
    <span style={{ fontSize: size, fontWeight: 800, color: C.ink, background: C.mustard, padding: '.35em .8em', borderRadius: 999, whiteSpace: 'nowrap' }}>
      ×2<span className={short ? 'qz-wide' : undefined}> Dubbla poäng</span>
    </span>
  );
}

function MediaFailed({ icon, text, max }) {
  return (
    <div style={{ maxWidth: '100%', height: `min(${css(max)}, 140px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 24px', borderRadius: 18, background: C.sand, color: C.ink, fontSize: 16, fontWeight: 600, textAlign: 'center' }}>
      <span style={{ fontSize: 22 }}>{icon}</span>
      {text}
    </div>
  );
}

// Where each question's video had got to. The preview and the question are
// different views, so without this the video would start over between them.
let position = { id: null, t: 0 };
let unduckT = null;

function Video({ src, id, max, wide, paused, muted }) {
  const ref = useRef(null);
  const [err, setErr] = useState(false);
  const [blocked, setBlocked] = useState(false); // the browser refused to play with sound
  useEffect(() => { setErr(false); setBlocked(false); }, [src]);

  useEffect(() => {
    const v = ref.current;
    if (!v || err) return;
    v.muted = muted || blocked;
    if (paused) { v.pause(); return; }
    const p = v.play();
    if (p) p.catch((e) => { if (e.name === 'NotAllowedError' && !v.muted) setBlocked(true); });
  }, [src, paused, muted, blocked, err]);

  // no background music over the video's own sound
  const duck = () => {
    const v = ref.current;
    const silent = !v || v.muted || v.paused || v.webkitAudioDecodedByteCount === 0;
    clearTimeout(unduckT); Sound.duckMusic(!silent);
  };
  useEffect(() => () => { clearTimeout(unduckT); unduckT = setTimeout(() => Sound.duckMusic(false), 400); }, []);

  if (err) return <MediaFailed icon="🎬" text="Videon kunde inte spelas." max={max} />;
  return (
    <div style={{ position: 'relative', maxWidth: wide }}>
      <video ref={ref} src={src} loop playsInline controls onError={() => setErr(true)}
        onLoadedMetadata={(e) => { if (position.id === id && position.t < e.currentTarget.duration) e.currentTarget.currentTime = position.t; }}
        onTimeUpdate={(e) => { position = { id, t: e.currentTarget.currentTime }; duck(); }}
        onPause={duck} onVolumeChange={duck}
        style={{ display: 'block', maxHeight: max, maxWidth: '100%', borderRadius: 18, background: '#000' }} />
      {blocked && !muted && (
        <button onClick={() => { const v = ref.current; v.muted = false; v.play().catch(() => {}); setBlocked(false); }}
          style={{ position: 'absolute', top: 10, left: 10, border: 'none', cursor: 'pointer', borderRadius: 999, padding: '10px 16px', background: C.mustard, color: C.ink, fontSize: 15, fontWeight: 800, fontFamily: 'inherit' }}>
          🔊 Slå på ljudet
        </button>
      )}
    </div>
  );
}

export function Media({ image, video, id, paused, muted, max = 260 }) {
  const [err, setErr] = useState(false);
  useEffect(() => { setErr(false); }, [image]);
  if (!image && !video) return null;
  const wide = image && video ? '48%' : '100%';
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
      {image && (err
        ? <MediaFailed icon="🖼️" text="Bilden kunde inte laddas." max={max} />
        : <img src={image} alt="" onError={() => setErr(true)} style={{ maxHeight: max, maxWidth: wide, borderRadius: 18, objectFit: 'cover' }} />)}
      {video && <Video src={video} id={id} max={max} wide={wide} paused={paused} muted={muted} />}
    </div>
  );
}

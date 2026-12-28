'use client';
import { useState, useEffect, useRef } from 'react';
import { Sound } from '@/lib/sound';
import { SHAPES } from '@/lib/game';

export function Shape({ index, size = 40 }) {
  const s = SHAPES[index];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {s.name === 'bolt' && <polygon points="58,6 22,56 44,56 40,94 78,40 54,40" fill="#fff" />}
      {s.name === 'star' && <polygon points="50,8 61,38 93,38 67,57 76,88 50,70 24,88 33,57 7,38 39,38" fill="#fff" />}
      {s.name === 'heart' && <path d="M50 88 C20 62 8 44 8 30 C8 16 19 8 31 8 C39 8 46 12 50 19 C54 12 61 8 69 8 C81 8 92 16 92 30 C92 44 80 62 50 88 Z" fill="#fff" />}
      {s.name === 'hexagon' && <polygon points="50,6 88,28 88,72 50,94 12,72 12,28" fill="#fff" />}
    </svg>
  );
}

export function Card({ children, wide = 1060 }) {
  return (
    <div style={{ width: `min(${wide}px,100%)`, background: '#fff', borderRadius: 30, border: '1px solid rgba(0,0,0,.06)', boxShadow: '0 36px 90px -40px rgba(0,0,0,.45)', overflow: 'hidden' }}>
      {children}
    </div>
  );
}

// A drawn phone on large screens. On a real phone it fills the screen (globals.css).
export function Phone({ children, bg = '#101010' }) {
  return (
    <div className="qz-phone">
      <div className="qz-phone-screen" style={{ background: bg }}>
        {children}
      </div>
    </div>
  );
}

export function Avatar({ avatar, initial, color, size = 26 }) {
  const base = { width: size, height: size, borderRadius: '50%', flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };
  if (avatar && avatar.startsWith('data:')) return <img src={avatar} alt="" style={{ ...base, objectFit: 'cover' }} />;
  if (avatar) return <span style={{ ...base, fontSize: Math.round(size * 0.62), background: 'rgba(0,0,0,.07)' }}>{avatar}</span>;
  return <span style={{ ...base, color: '#fff', fontSize: Math.round(size * 0.45), fontWeight: 800, background: color }}>{initial}</span>;
}

export function Tag({ children, color = '#00A58F' }) {
  return <span className="mono" style={{ fontSize: 11, letterSpacing: '.16em', textTransform: 'uppercase', color }}>{children}</span>;
}

export function DoubleBadge() {
  return (
    <span className="mono" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: '#3a2600', background: '#FFAE38', padding: '6px 12px', borderRadius: 999 }}>
      ×2 Dubbla poäng
    </span>
  );
}

function MediaFailed({ icon, text, max }) {
  return (
    <div className="mono" style={{ maxWidth: '100%', height: Math.min(max, 140), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 24px', borderRadius: 18, background: '#F4F3EF', color: '#6E6C63', fontSize: 14, textAlign: 'center', border: '1px dashed rgba(0,0,0,.15)' }}>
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
          style={{ position: 'absolute', top: 10, left: 10, border: 'none', cursor: 'pointer', borderRadius: 999, padding: '10px 16px', background: '#FFAE38', color: '#3a2600', fontSize: 15, fontWeight: 800, fontFamily: 'inherit' }}>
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
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, marginBottom: 18 }}>
      {image && (err
        ? <MediaFailed icon="🖼️" text="Bilden kunde inte laddas." max={max} />
        : <img src={image} alt="" onError={() => setErr(true)} style={{ maxHeight: max, maxWidth: wide, borderRadius: 18, objectFit: 'cover' }} />)}
      {video && <Video src={video} id={id} max={max} wide={wide} paused={paused} muted={muted} />}
    </div>
  );
}

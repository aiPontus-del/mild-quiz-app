'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { box, project, unproject, clampTo } from '@/lib/map';
import { C } from '@/lib/brand';

const MAX_SCALE = 14; // screen pixels per map unit, about 1 km per pixel
let loading = null;
// The map is one file on our own server. Fetched while the question is being
// read, so that it is there when the time starts.
export function loadMap() {
  if (!loading) {
    loading = fetch('/assets/karta-1.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    loading.catch(() => { loading = null; });
  }
  return loading;
}

function useMapData() {
  const [data, setData] = useState(null);
  useEffect(() => {
    let live = true, t;
    const get = () => loadMap().then((d) => live && setData(d), () => { if (live) t = setTimeout(get, 1500); });
    get();
    return () => { live = false; clearTimeout(t); };
  }, []);
  return data;
}

export function Pin({ color = C.red, size = 40, children }) {
  return (
    <span style={{ position: 'relative', display: 'block', width: size, height: size * 1.25, filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.4))' }}>
      <svg width={size} height={size * 1.25} viewBox="0 0 40 50" aria-hidden="true">
        <path d="M20 49C14 38 3 30 3 19a17 17 0 0 1 34 0C37 30 26 38 20 49Z" fill={color} stroke="#fff" strokeWidth="3" />
        {!children && <circle cx="20" cy="19" r="6" fill="#fff" />}
      </svg>
      {children && <span style={{ position: 'absolute', left: 0, right: 0, top: size * 0.15, height: size * 0.65, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{children}</span>}
    </span>
  );
}

// marks: [{ key, lat, lon, node, z }], node is drawn with its bottom centre on the place.
// onPick: makes the map something to tap, drag and zoom. fit: zoom in on the marks.
export default function WorldMap({ area, marks = [], onPick, fit, line, height, label }) {
  const ref = useRef(null);
  const data = useMapData();
  const [size, setSize] = useState(null);
  const [view, setView] = useState(null); // { x, y, s }: map position at the centre, and scale
  const touches = useRef(new Map());
  const gesture = useRef(null);
  const b = box(area);

  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => { if (el.clientWidth && el.clientHeight) setSize({ w: el.clientWidth, h: el.clientHeight }); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { setView(null); }, [area]);

  const minScale = size ? Math.min(size.w / b.w, size.h / b.h) : 1;
  function limit(v) {
    const s = Math.min(MAX_SCALE, Math.max(minScale, v.s));
    const axis = (c, start, len, px) => { const half = px / s / 2; return half * 2 >= len ? start + len / 2 : Math.min(start + len - half, Math.max(start + half, c)); };
    return { s, x: axis(v.x, b.x, b.w, size.w), y: axis(v.y, b.y, b.h, size.h) };
  }
  function start() {
    if (!fit || !marks.length) return { x: b.x + b.w / 2, y: b.y + b.h / 2, s: minScale };
    const ps = marks.map(project);
    const xs = ps.map((p) => p.x), ys = ps.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // room for the pins above their places, and never closer than about 600 km across
    const s = Math.min((size.w - 150) / Math.max(1, x1 - x0), (size.h - 130) / Math.max(1, y1 - y0), size.w / 60);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - 20 / s, s };
  }
  const v = size && limit(view || start());
  const toPx = (place) => { const p = project(place); return { x: (p.x - v.x) * v.s + size.w / 2, y: (p.y - v.y) * v.s + size.h / 2 }; };
  const toPlace = (px, py) => clampTo(area, unproject({ x: v.x + (px - size.w / 2) / v.s, y: v.y + (py - size.h / 2) / v.s }));
  // zoom so that the point under the fingers (or the pin) stays where it is
  function zoomAt(from, factor, px, py, dx = 0, dy = 0) {
    const s = Math.min(MAX_SCALE, Math.max(minScale, from.s * factor));
    const mx = from.x + (px - size.w / 2) / from.s, my = from.y + (py - size.h / 2) / from.s;
    setView(limit({ s, x: mx - (px + dx - size.w / 2) / s, y: my - (py + dy - size.h / 2) / s }));
  }
  function zoom(factor) {
    const p = marks[0] && toPx(marks[0]);
    const seen = p && p.x > 0 && p.y > 0 && p.x < size.w && p.y < size.h;
    if (seen) { const c = project(marks[0]); setView(limit({ s: v.s * factor, x: c.x, y: c.y })); }
    else zoomAt(v, factor, size.w / 2, size.h / 2);
  }

  const local = (e) => { const r = ref.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function begin(moved) {
    const ps = [...touches.current.values()];
    if (!ps.length) { gesture.current = null; return; }
    const mid = { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length };
    gesture.current = { from: v, mid, dist: ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0, moved };
  }
  const down = (e) => {
    if (e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, local(e));
    begin(touches.current.size > 1);
  };
  const move = (e) => {
    const g = gesture.current;
    if (!g || !touches.current.has(e.pointerId)) return;
    touches.current.set(e.pointerId, local(e));
    const ps = [...touches.current.values()];
    const mid = { x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length };
    const dx = mid.x - g.mid.x, dy = mid.y - g.mid.y;
    if (!g.moved && Math.hypot(dx, dy) < 9) return; // a tap is never perfectly still
    g.moved = true;
    const factor = g.dist ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / g.dist : 1;
    zoomAt(g.from, factor, g.mid.x, g.mid.y, dx, dy);
  };
  const up = (e) => {
    const g = gesture.current;
    if (!touches.current.delete(e.pointerId)) return;
    if (g && !g.moved && e.type === 'pointerup') { const p = local(e); onPick(toPlace(p.x, p.y)); }
    begin(true); // a finger left after a pinch must not drop a pin
  };
  const key = (e) => {
    const step = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
    if (e.key === '+' || e.key === '-') { e.preventDefault(); zoom(e.key === '+' ? 1.8 : 1 / 1.8); }
    if (!step) return;
    e.preventDefault();
    const p = marks[0] ? toPx(marks[0]) : { x: size.w / 2, y: size.h / 2 };
    onPick(toPlace(p.x + step[0], p.y + step[1]));
  };
  const handlers = onPick && v ? { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onKeyDown: key, tabIndex: 0 } : {};
  const zoomBtn = { width: 46, height: 46, border: 'none', borderRadius: 14, background: C.cream, color: C.ink, fontSize: 26, fontWeight: 700, lineHeight: 1, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,.35)', touchAction: 'manipulation' };
  const ends = line && v && [toPx(line[0]), toPx(line[1])];

  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 18, background: '#BFE0F2', width: '100%', height, flex: height ? 'none' : 1, minHeight: 0 }}>
      <div ref={ref} role={onPick ? 'application' : 'img'} aria-label={label} {...handlers}
        style={{ position: 'absolute', inset: 0, touchAction: onPick ? 'none' : undefined, cursor: onPick ? 'crosshair' : undefined, userSelect: 'none', WebkitUserSelect: 'none' }}>
        {v && data && (
          <svg width={size.w} height={size.h} style={{ display: 'block' }} aria-hidden="true"
            viewBox={[(v.x - size.w / v.s / 2) * 10, (v.y - size.h / v.s / 2) * 10, (size.w / v.s) * 10, (size.h / v.s) * 10].join(' ')}>
            {/* land that crosses the date line is drawn at both edges */}
            <clipPath id="varlden"><rect x="0" y="-20000" width="36000" height="80000" /></clipPath>
            <g clipPath="url(#varlden)">
            <path d={data.land} fill="#F6F1E4" stroke="#6FA3BF" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <path d={data.borders} fill="none" stroke="#B9AE93" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            </g>
          </svg>
        )}
        {ends && (
          <svg width={size.w} height={size.h} style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
            <line x1={ends[0].x} y1={ends[0].y} x2={ends[1].x} y2={ends[1].y} stroke={C.ink} strokeWidth="2.5" strokeDasharray="3 7" strokeLinecap="round" />
          </svg>
        )}
        {v && marks.map((m) => {
          const p = toPx(m);
          return <div key={m.key} style={{ position: 'absolute', left: p.x, top: p.y, transform: 'translate(-50%,-100%)', zIndex: m.z || 1, pointerEvents: 'none' }}>{m.node}</div>;
        })}
        {!data && <div className="mono" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#33596C', fontSize: 13 }}>Laddar kartan…</div>}
      </div>
      {onPick && v && (
        <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'grid', gap: 8, zIndex: 500 }}>
          <button type="button" aria-label="Zooma in" style={zoomBtn} onClick={() => zoom(1.8)}>+</button>
          <button type="button" aria-label="Zooma ut" style={zoomBtn} onClick={() => zoom(1 / 1.8)}>−</button>
        </div>
      )}
    </div>
  );
}

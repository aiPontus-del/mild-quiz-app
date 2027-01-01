// The TV studio in 3D behind the host screen. It only draws decoration: every text,
// button and number is ordinary HTML in front of it (components/Host.js), so the game
// works the same if this never loads, is too slow or stops half way.
//
// The HTML decides where things are. Elements with data-3d get something drawn behind
// them, in the same place and size:
//   title   the name in letters with depth
//   qr      wires up to the ceiling
//   fig     a player (data-key is the id in view.people), standing on the lower edge
//   block   a box in the colour data-color, used for the teams and the podium
//   sign    the sign with light bulbs over the podium
// data-delay (seconds) and data-from="up" | "down" say how it comes in.
import * as T from 'three';
import { C, DISPLAY } from '@/lib/brand';
import ABC from '@/lib/bokstaver.json'; // the letters of Bowlby One (SIL OFL) as outlines

const TEXT = 'Figtree,system-ui,sans-serif';
const U = 0.0271;            // one unit in the 1280 x 720 drawing, in the studio's own measure
const EYE = 9.2, FAR = 30;   // the camera's height and distance to what stands in line with the HTML
const LOW = EYE - 360 * U;   // the height at the lower edge of the screen

const ease = { out: (t) => 1 - (1 - t) ** 3, in: (t) => t * t, both: (t) => t * t * (3 - 2 * t), back: (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2 };

// options: still = no movement, patient = never give up because it is slow (for tests),
// onFail(why) = the studio has stopped: 'slow', 'lost' or 'error'
export function createStudio(canvas, { still = false, patient = false, onFail } = {}) {
  const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: patient, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !patient });
  R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 1.05;
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
  const S = new T.Scene(); S.background = new T.Color(C.deep); S.fog = new T.Fog(C.deep, 42, 80);
  const cam = new T.PerspectiveCamera(36, 16 / 9, 1, 120); cam.position.set(0, EYE, FAR);
  const sharp = R.capabilities.getMaxAnisotropy();

  // ---------- movement ----------
  let tweens = [], now = 0;
  const tween = (dur, fn, { delay = 0, e = ease.out, done } = {}) => {
    if (still) { fn(1); done?.(); return; }
    tweens.push({ t: -delay, dur, fn, e, done });
  };

  // ---------- shapes ----------
  const unit = new T.PlaneGeometry(1, 1), cube = new T.BoxGeometry(1, 1, 1), mats = {};
  const bright = [C.cream, C.sand, C.mustard];
  const mat = (color, rough = 0.42) => (mats[color + rough] ||= new T.MeshStandardMaterial({ color, roughness: rough, emissive: color, emissiveIntensity: bright.includes(color) ? 0.16 : 0.1 }));
  const mesh = (g, m, parent, cast = true) => { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; parent?.add(o); return o; };
  const group = (parent, x = 0, y = 0, z = 0) => { const g = new T.Group(); g.position.set(x, y, z); parent?.add(g); return g; };
  function rect(w, h, r) {
    const s = new T.Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2);
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return s;
  }
  function extrude(shape, d, b = 0.08, curve = 8) {
    const g = new T.ExtrudeGeometry(shape, { depth: d - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: curve });
    g.translate(0, 0, b - d / 2); return g;
  }
  // A box with round corners whose front is at z = 0, where it covers the HTML exactly
  const box = (w, h, d, r, color, parent) => { const m = mesh(extrude(rect(w, h, r), d, Math.min(0.1, d / 4, w / 4, h / 4)), mat(color), parent); m.position.z = -d / 2; m.own = true; return m; };
  const drop = (g) => { g.removeFromParent(); g.traverse((o) => { if (o.own) o.geometry.dispose(); if (o.isInstancedMesh) { o.dispose(); } }); };

  // ---------- letters with depth ----------
  const glyphs = {}, front = new T.MeshBasicMaterial({ color: C.cream, toneMapped: false, fog: false });
  function glyph(ch) {
    if (glyphs[ch]) return glyphs[ch];
    const p = new T.ShapePath(), k = 1 / ABC.upm;
    for (const [op, ...a] of ABC.g[ch].p) {
      const v = a.map((n) => n * k);
      if (op === 'M') p.moveTo(...v); else if (op === 'L') p.lineTo(...v); else if (op === 'Q') p.quadraticCurveTo(...v); else p.bezierCurveTo(...v);
    }
    return (glyphs[ch] = { w: ABC.g[ch].w * k, g: new T.ExtrudeGeometry(p.toShapes(true), { depth: 0.15, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 5 }) });
  }
  const canWrite = (txt) => [...txt].every((ch) => ch === ' ' || ABC.g[ch]);
  function word(txt, parent) {
    const g = group(parent); let x = 0;
    for (const ch of txt) { if (ch === ' ') { x += 0.26; continue; } const q = glyph(ch); mesh(q.g, [front, mat('#A58F63', 0.6)], g, false).position.x = x; x += q.w + 0.045; }
    g.width = x - 0.045; return g;
  }

  // ---------- light bulbs, each group drawn at once ----------
  const halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,211,107,.75)'); r.addColorStop(0.35, 'rgba(255,190,70,.22)'); r.addColorStop(1, 'rgba(255,180,60,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const ball = new T.SphereGeometry(1, 12, 8), lit = new T.MeshBasicMaterial({ toneMapped: false }), glow = new T.MeshBasicMaterial({ map: halo, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
  function bulbs(points, r, parent) {
    const b = new T.InstancedMesh(ball, lit, points.length), a = new T.InstancedMesh(unit, glow, points.length);
    const m = new T.Matrix4(), on = new T.Color(C.glow), off = new T.Color('#5b4420'), col = new T.Color();
    points.forEach((p, i) => { b.setMatrixAt(i, m.makeScale(r, r, r).setPosition(...p)); a.setMatrixAt(i, m.makeScale(r * 7, r * 7, 1).setPosition(p[0], p[1], p[2] + r)); });
    b.light = (fn) => { points.forEach((_, i) => { const v = fn(i); b.setColorAt(i, col.copy(off).lerp(on, v)); a.setColorAt(i, col.setScalar(v)); }); b.instanceColor.needsUpdate = a.instanceColor.needsUpdate = true; };
    b.light(() => 1); parent.add(b, a); return b;
  }

  // ---------- light ----------
  {
    const env = new T.Scene(), put = (c, i, x, y, z, w, h, d) => { const m = new T.Mesh(cube, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.scale.set(w, h, d); env.add(m); };
    put('#2c5148', 0.9, 0, 0, 0, 40, 40, 40);
    put('#fff1d6', 9, -8, 14, 6, 9, 0.5, 5); put('#fff1d6', 7, 9, 13, 8, 7, 0.5, 5); put('#ffcf80', 4, 0, 5, 18, 16, 3, 0.5);
    const p = new T.PMREMGenerator(R); S.environment = p.fromScene(env, 0.03).texture; S.environmentIntensity = 0.75; p.dispose();
  }
  S.add(new T.HemisphereLight('#fff3dc', '#5a2a1c', 0.9));
  const key = new T.DirectionalLight('#fff0d4', 2.1); key.position.set(-9, 24, 22); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 22, bottom: -12, near: 1, far: 60 });
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.05; key.shadow.radius = 4;
  S.add(key, key.target);

  // ---------- the studio ----------
  const room = group(S), lamps = group(room), lights = [];
  // Dims the studio when there is something to read in front of it
  const shade = new T.MeshBasicMaterial({ color: C.ground, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false });
  for (const flat of [0, 1]) { const m = new T.Mesh(new T.PlaneGeometry(160, flat ? 50 : 90), shade); m.renderOrder = 1.5; if (flat) { m.rotation.x = -Math.PI / 2; m.position.set(0, 0.02, 22); } else m.position.set(0, 45, -3); room.add(m); }
  function arch(parent) {
    const g = group(parent, 0, 3.4, -7);
    const ring = (ro, ri, z, color) => {
      const s = new T.Shape();
      s.moveTo(-ro, -3.4); s.lineTo(-ro, 0); s.absarc(0, 0, ro, Math.PI, 0, true); s.lineTo(ro, -3.4); s.lineTo(ri, -3.4); s.lineTo(ri, 0); s.absarc(0, 0, ri, 0, Math.PI, false); s.lineTo(-ri, -3.4);
      mesh(extrude(s, 3, 0.1, 40), mat(color), g).position.z = z;
    };
    ring(13.1, 11.1, 2.2, C.red); ring(11.2, 9.1, 1, C.mustard); ring(9.2, 7.2, -0.2, C.cream);
    const s = new T.Shape(); s.moveTo(-7.4, -3.4); s.lineTo(-7.4, 0); s.absarc(0, 0, 7.4, Math.PI, 0, true); s.lineTo(7.4, -3.4);
    mesh(new T.ShapeGeometry(s, 40), mat(C.mid, 0.8), g, false).position.z = -1.5;
    const pts = [];
    for (let i = 0; i <= 34; i++) { const a = Math.PI * i / 34; pts.push([-Math.cos(a) * 10.15, Math.sin(a) * 10.15, 2.58]); }
    for (let y = -1; y > -3; y -= 0.95) pts.push([-10.15, y, 2.58], [10.15, y, 2.58]);
    lights.push(bulbs(pts, 0.17, g));
  }
  arch(room);
  { const m = group(room); m.scale.y = -1; arch(m); m.traverse((o) => { o.castShadow = o.receiveShadow = false; }); } // the floor is shiny
  {
    const floor = mesh(new T.PlaneGeometry(160, 60), new T.MeshStandardMaterial({ color: '#6d1f10', roughness: 0.38, transparent: true, opacity: 0.86 }), room, false);
    floor.rotation.x = -Math.PI / 2; floor.position.z = 20; floor.renderOrder = 1;
    const wall = mesh(new T.PlaneGeometry(160, 90), mat(C.ground, 0.9), room, false); wall.position.set(0, 45, -9.5);
    const under = new T.Mesh(new T.PlaneGeometry(160, 46), new T.MeshBasicMaterial({ color: '#0d332c' })); under.position.set(0, -23, -9.5); room.add(under);
    const strip = mesh(new T.BoxGeometry(160, 0.5, 0.3), mat(C.mustard), room, false); strip.position.set(0, 0.25, -8.76);
    const N = 48, rib = new T.InstancedMesh(new T.BoxGeometry(0.5, 60, 0.5), mat('#17503f', 0.8), N), m4 = new T.Matrix4();
    for (let i = 0; i < N; i++) rib.setMatrixAt(i, m4.makeTranslation((i < N / 2 ? -1 : 1) * (14.5 + (i % (N / 2)) * 1.9), 30, -9.2));
    rib.receiveShadow = true; room.add(rib);
    const can = new T.CylinderGeometry(0.55, 0.75, 1.5, 16), cone = new T.CylinderGeometry(0.5, 3.6, 15, 24, 1, true), black = mat('#0a211c');
    const beam = new T.MeshBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0.045, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, fog: false });
    mesh(new T.BoxGeometry(120, 0.25, 0.25), black, lamps).position.set(0, 18.6, -3.2);
    for (let i = -7; i <= 7; i++) { const g = group(lamps, i * 5.6, 18, -3.2); g.rotation.set(0.14, 0, -i * 0.05); mesh(can, black, g); const b = new T.Mesh(cone, beam); b.position.y = -8; g.add(b); bulbs([[0, -0.75, 0]], 0.4, g); }
  }

  // ---------- players ----------
  const body = new T.LatheGeometry([[0, 0], [0.5, 0], [0.62, 0.07], [0.6, 0.2], [0.42, 0.62], [0.33, 1.05], [0.3, 1.25], [0, 1.3]].map((p) => new T.Vector2(...p)), 24);
  const coin = new T.CylinderGeometry(0.62, 0.62, 0.26, 32).rotateX(Math.PI / 2), rim = new T.TorusGeometry(0.62, 0.085, 10, 36), arm = new T.CapsuleGeometry(0.1, 0.52, 4, 8).translate(0, -0.3, 0), hand = new T.SphereGeometry(0.15, 10, 8);
  const TALL = 2.5, GREY = '#71857b';
  function drawFace(f, p) {
    const c = f.canvas, g = c.getContext('2d'), w = c.width, photo = p.avatar?.startsWith('data:');
    const plain = () => {
      g.globalAlpha = 1; g.clearRect(0, 0, w, w); g.fillStyle = p.bg || (p.avatar ? C.sand : p.color); g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, 7); g.fill();
      if (!photo) { g.fillStyle = C.cream; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${w * 0.56}px ${p.avatar ? TEXT : DISPLAY}`; g.fillText(p.avatar || p.initial || '', w / 2, w * 0.53); }
      f.tex.needsUpdate = true;
    };
    plain();
    if (photo) {
      const i = new Image();
      i.onload = () => { if (f.avatar !== p.avatar || dead) return; plain(); g.save(); g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, 7); g.clip(); const s = Math.min(i.width, i.height); g.drawImage(i, (i.width - s) / 2, (i.height - s) / 2, s, s, 0, 0, w, w); g.restore(); f.tex.needsUpdate = true; wake(); };
      i.src = p.avatar;
    }
  }
  const figs = new Map();
  function person(id) {
    const g = group(S), tilt = group(g), f = { id, g, tilt, seed: figs.size * 1.7, from: new T.Vector3(), to: new T.Vector3(), t: 1, s0: 1, s1: 1, arm: 0.35 };
    f.body = mesh(body, mat(C.red), tilt);
    const head = group(tilt, 0, 1.78, 0); f.coin = mesh(coin, mat(C.sand), head); mesh(rim, mat(C.cream), head, false);
    f.canvas = document.createElement('canvas'); f.canvas.width = f.canvas.height = 192;
    f.tex = new T.CanvasTexture(f.canvas); f.tex.colorSpace = T.SRGBColorSpace; f.tex.anisotropy = sharp;
    f.face = new T.Mesh(unit, new T.MeshBasicMaterial({ map: f.tex, transparent: true, toneMapped: false, fog: false })); f.face.scale.set(1.2, 1.2, 1); f.face.position.z = 0.14; f.face.renderOrder = 2; head.add(f.face);
    f.arms = [-1, 1].map((d) => { const a = group(tilt, d * 0.36, 1.08, 0.02); a.stick = mesh(arm, mat(C.red), a, false); mesh(hand, mat(C.cream), a, false).position.y = -0.64; return a; });
    figs.set(id, f); return f;
  }
  function dress(f, p) { // colours and face, only when something has changed
    const look = [p.color, p.bg, p.initial, p.avatar?.length, p.avatar?.slice(-24), p.connected].join('|');
    if (f.look === look) return;
    f.look = look; f.avatar = p.avatar;
    const gone = p.connected === false, m = mat(gone ? GREY : p.color || C.red);
    f.body.material = f.arms[0].stick.material = f.arms[1].stick.material = m; f.coin.material = mat(gone ? GREY : p.bg || (p.avatar ? C.sand : p.color)); f.face.material.opacity = gone ? 0.45 : 1;
    drawFace(f, p);
  }
  function remove(f) { f.g.removeFromParent(); f.tex.dispose(); f.face.material.dispose(); figs.delete(f.id); }
  function move(dt) {
    for (const f of figs.values()) {
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / f.dur); const t = Math.max(0, f.t), e = f.fall ? ease.in(t) : ease.both(t);
        f.g.visible = f.t > 0 || !f.fall;
        f.g.position.lerpVectors(f.from, f.to, e); if (!f.fall) f.g.position.y += Math.sin(t * Math.PI) * Math.min(1.2, f.from.distanceTo(f.to) * 0.25);
        f.g.scale.setScalar(f.s0 + (f.s1 - f.s0) * e); f.land = now;
      }
      if (still) { f.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (f.glad ? 2.5 : 0.35); }); continue; }
      const since = now - (f.land ?? -9), sq = Math.exp(-since * 6) * Math.sin(since * 22) * 0.18;
      f.tilt.position.y = f.glad ? Math.abs(Math.sin(now * 5 + f.seed)) * 0.32 : 0;
      f.tilt.scale.set(1 + sq / 2, 1 - sq, 1 + sq / 2); f.tilt.rotation.z = Math.sin(now * 1.6 + f.seed) * 0.04;
      f.arm = T.MathUtils.damp(f.arm, f.glad ? 2.5 + Math.sin(now * 9 + f.seed) * 0.3 : 0.35, 9, dt);
      f.arms[1].rotation.z = f.arm; f.arms[0].rotation.z = -f.arm;
    }
  }

  // ---------- confetti ----------
  const rain = (() => {
    const N = 240, m = new T.InstancedMesh(new T.PlaneGeometry(0.24, 0.36), new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false }), N), cols = [C.red, C.mustard, C.cream, C.blue, C.glow].map((c) => new T.Color(c)), o = new T.Object3D();
    const bits = Array.from({ length: N }, (_, i) => { m.setColorAt(i, cols[i % 5]); return { p: new T.Vector3(), v: new T.Vector3(), r: Math.random() * 6, w: 2 + Math.random() * 5 }; });
    m.frustumCulled = false; m.visible = false; S.add(m);
    m.start = () => { if (still) return; m.visible = true; bits.forEach((b) => { b.p.set((Math.random() - 0.5) * 40, 20 + Math.random() * 16, -6 + Math.random() * 9); b.v.set(Math.random() - 0.5, -2.4 - Math.random() * 1.8, 0); }); };
    m.fall = (dt) => { if (!m.visible) return; bits.forEach((b, i) => { b.p.addScaledVector(b.v, dt); b.p.x += Math.sin(now * 1.5 + b.r) * dt; if (b.p.y < 0) b.p.y = 20 + Math.random() * 3; o.position.copy(b.p); o.rotation.set(now * b.w, b.r, now * b.w * 0.6); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; };
    return m;
  })();

  // ---------- following the HTML ----------
  let view = { scene: 'calm', people: {} }, W = 0, H = 0, px = 1, ratio = 1, top = 20, parts = new Map(), shelves = [], since = 0;
  const X = (x) => (x - W / 2) / px * U, Y = (y) => LOW + (H - y) / px * U;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    const r = Math.min(ratio, window.devicePixelRatio || 1, Math.sqrt(2560 * 1440 / (w * h)));
    if (w === W && h === H && r === resize.r) return false;
    W = w; H = h; resize.r = r; px = Math.max(0.62, Math.min(W / 1280, H / 720)); // as --u in globals.css
    R.setPixelRatio(r); R.setSize(W, H, false);
    // The lower edge is always the same. A wider or higher window only shows more of the studio.
    top = H / px * U + LOW; lens();
    return true;
  }
  // The screen is a window into the studio. When the mouse moves the eye moves, but what stands
  // in the window (z = 0) keeps its place, so the figures stay with their names.
  const eye = { x: 0, y: 0, tx: 0, ty: 0 };
  function lens(a = -W / px * U / 2, b = -a, t = top, l = LOW) {
    const k = 1 / FAR, x = eye.x, y = EYE + eye.y;
    cam.position.set(x, y, FAR);
    cam.projectionMatrix.makePerspective((a - x) * k, (b - x) * k, (t - y) * k, (l - y) * k, 1, 120);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  const look = (e) => { eye.tx = (e.clientX / W - 0.5) * 16; eye.ty = (0.5 - e.clientY / H) * 5; };
  function glide(dt) {
    if (still) return;
    const calm = view.scene === 'calm', x = calm ? 0 : eye.tx, y = calm ? 0 : eye.ty;
    if (Math.abs(eye.x - x) + Math.abs(eye.y - y) < 0.005) return;
    eye.x = T.MathUtils.damp(eye.x, x, 3, dt); eye.y = T.MathUtils.damp(eye.y, y, 3, dt); lens();
  }
  const place = (r) => ({ x: X(r.left + r.width / 2), y: Y(r.top + r.height / 2), w: r.width / px * U, h: r.height / px * U });
  function build(kind, el, r, id) {
    const g = group(S, r.x, r.y, 0), p = { g, kind, id, size: `${r.w.toFixed(2)} ${r.h.toFixed(2)}` };
    if (kind === 'title') {
      if (!canWrite(el.textContent)) return p;
      const w = word(el.textContent, g), s = r.w / w.width; w.scale.setScalar(s); w.position.set(-r.w / 2, -0.37 * s, -0.16 * s);
    } else if (kind === 'qr') { for (const d of [-0.36, 0.36]) { const m = mesh(cube, mat('#0a211c'), g); m.scale.set(0.07, 30, 0.07); m.position.set(d * r.w, 15 + r.h / 2 - 0.2, -0.3); } } else if (kind === 'block') box(r.w, r.h, Number(el.dataset.deep || 2.4), 0.3, el.dataset.color, g);
    else if (kind === 'sign') {
      box(r.w, r.h, 0.5, 0.6, C.maroon, g); const n = Math.max(6, Math.round(r.w / 0.78)), pts = [];
      for (let i = 0; i < n; i++) { const x = -r.w / 2 + 0.6 + i * (r.w - 1.2) / (n - 1); pts.push([x, r.h / 2 - 0.24, 0.02], [x, -r.h / 2 + 0.24, 0.02]); }
      p.lights = bulbs(pts, 0.1, g); for (const d of [-0.36, 0.36]) { const m = mesh(cube, mat('#0a211c'), g); m.scale.set(0.07, 30, 0.07); m.position.set(d * r.w, 15 + r.h / 2, -0.3); }
    }
    return p;
  }
  function follow(snap) {
    const seen = new Set(), rows = new Map(), host = canvas.parentElement;
    let arch = 0;
    host.querySelectorAll('[data-3d]').forEach((el, n) => {
      const kind = el.dataset['3d'], q = el.getBoundingClientRect(); if (!q.width || !q.height) return;
      const r = place(q), delay = Number(el.dataset.delay || 0), from = el.dataset.from;
      if (kind === 'fig') {
        const p = view.people[el.dataset.key]; if (!p) return;
        const id = 'fig ' + el.dataset.key, feet = r.y - r.h / 2, s = r.h / TALL; seen.add(id);
        let f = figs.get(id); const fresh = !f || f.scene !== view.scene; if (!f) f = person(id);
        dress(f, p); f.glad = el.dataset.mood === 'glad';
        if (fresh || Math.abs(f.to.x - r.x) + Math.abs(f.to.y - feet) + Math.abs(f.s1 - s) > 0.02) {
          f.s0 = fresh ? s : f.g.scale.x; f.s1 = s; f.to.set(r.x, feet, 0); f.fall = fresh;
          if (fresh) f.from.set(r.x, top + 3, 0); else f.from.copy(f.g.position);
          f.t = still || (snap && !fresh) ? 1 : fresh ? -(delay || Math.min(n * 0.04, 0.8)) / 0.6 : 0; f.dur = fresh ? 0.6 : 0.5;
          if (f.t === 1) { f.g.position.copy(f.to); f.g.scale.setScalar(s); f.g.visible = true; }
        }
        f.scene = view.scene;
        if (el.dataset.row !== undefined) { const k = Math.round(q.bottom), row = rows.get(k) || { y: feet, a: 1e9, b: -1e9 }; row.a = Math.min(row.a, r.x - r.h * 0.34); row.b = Math.max(row.b, r.x + r.h * 0.34); rows.set(k, row); }
        return;
      }
      if (kind === 'qr') arch = r.x * (FAR + 5) / FAR;
      const id = `${kind} ${el.dataset.key || n} ${el.dataset.color || ''} ${view.scene}`; seen.add(id);
      let p = parts.get(id); const fresh = !p;
      if (p && p.size !== `${r.w.toFixed(2)} ${r.h.toFixed(2)}`) { const old = p; p = null; drop(old.g); }
      if (!p) { p = build(kind, el, r, id); parts.set(id, p); }
      p.g.position.x = r.x;
      if (fresh && from && !still) {
        const y0 = from === 'up' ? top + r.h : r.y - r.h; p.coming = true; p.g.position.y = y0; p.g.visible = false; p.y = r.y;
        tween(from === 'up' ? 0.8 : 0.7, (t) => { p.g.visible = true; p.g.position.y = y0 + (p.y - y0) * t; }, { delay, e: ease.back, done: () => { p.coming = false; } });
      } else if (p.coming) p.y = r.y; else p.g.position.y = r.y;
    });
    for (const f of [...figs.values()]) if (!seen.has(f.id)) remove(f);
    for (const [id, p] of [...parts]) if (!seen.has(id)) { drop(p.g); parts.delete(id); }
    // With many players the back rows stand on a shelf
    const list = [...rows.values()].sort((a, b) => b.y - a.y).slice(0, -1), low = Math.min(...[...rows.values()].map((r) => r.y));
    shelves.forEach((g, i) => { g.visible = i < list.length; });
    list.forEach((r, i) => {
      const g = (shelves[i] ||= (() => { const s = group(S); mesh(cube, mat(C.mid), s); mesh(cube, mat(C.mustard), s); return s; })()), w = Math.max(...[...rows.values()].map((q) => q.b - q.a)), h = r.y - low + 1.2, z = -0.9 - (list.length - i) * 0.02;
      g.visible = true; g.position.set((r.a + r.b) / 2, r.y, z); g.children[0].scale.set(w, h, 0.8); g.children[0].position.y = -h / 2; g.children[1].scale.set(w + 0.05, 0.14, 0.86); g.children[1].position.y = -0.07;
    });
    if (view.scene !== 'calm') room.position.x = arch;
  }

  // ---------- every picture ----------
  let raf = 0, dead = false, last = 0, drawn = 0, warm = 0, count = 0, mark = 0, blink = 0;
  const fail = (why) => { if (dead) return; dispose(); onFail?.(why); };
  function dispose() {
    if (dead) return; dead = true; cancelAnimationFrame(raf);
    canvas.removeEventListener('webglcontextlost', lost); document.removeEventListener('visibilitychange', restart); window.removeEventListener('resize', wake); window.removeEventListener('pointermove', look);
    try { [...figs.values()].forEach(remove); S.traverse((o) => { o.geometry?.dispose(); }); S.environment?.dispose(); R.dispose(); } catch (e) {}
  }
  const lost = (e) => { e.preventDefault(); fail('lost'); };
  const restart = () => { mark = 0; warm = 0; wake(); };
  const busy = () => tweens.length > 0 || [...figs.values()].some((f) => f.t < 1);
  function frame(ms) {
    raf = 0; if (dead) return;
    try {
      // Half the pictures are enough when nothing much is happening
      if (view.scene !== 'calm' || busy()) raf = requestAnimationFrame(frame);
      const gap = ms - last; last = ms; pace(ms, gap);
      if (dead || (!busy() && view.scene === 'lobby' && ms - drawn < 30)) return;
      const dt = Math.min(0.25, (ms - drawn) / 1000); drawn = ms; now += dt;
      const moved = resize();
      if (moved || ms - since > 250) { since = ms; follow(moved); }
      const list = tweens; tweens = [];
      for (const w of list) { w.t += dt; if (w.t < 0) { tweens.push(w); continue; } const t = Math.min(1, w.t / w.dur); w.fn(w.e(t)); if (t < 1) tweens.push(w); else w.done?.(); }
      glide(dt); move(dt); rain.fall(dt);
      if (!still && view.scene !== 'calm' && Math.floor(now * 8) !== blink) { blink = Math.floor(now * 8); const on = (i) => ((i + blink) % 4 === 0 ? 0.35 : 1); lights.forEach((b) => b.light(on)); parts.forEach((p) => p.lights?.light(on)); }
      R.render(S, cam);
    } catch (e) { console.error(e); fail('error'); }
  }
  // Too slow: fewer pixels, then no shadows, and then the studio is turned off
  function pace(ms, gap) {
    if (patient || gap > 1000 || document.visibilityState !== 'visible') { mark = 0; return; }
    if (!mark) { mark = ms; count = 0; return; }
    count += 1;
    if (ms - mark < 2000) return;
    const fps = count * 1000 / (ms - mark); mark = ms; count = 0;
    if (warm++ < 1 || fps > 24) return; // the first moment is always slow
    if (ratio > 1) ratio = 1; else if (R.shadowMap.enabled) { R.shadowMap.enabled = false; key.castShadow = false; S.traverse((o) => { if (o.material) [o.material].flat().forEach((m) => { m.needsUpdate = true; }); }); } else if (ratio > 0.7) ratio = 0.66; else fail('slow');
  }
  function wake() { if (!raf && !dead) { raf = requestAnimationFrame(frame); } }

  ratio = 1.5;
  canvas.addEventListener('webglcontextlost', lost); document.addEventListener('visibilitychange', restart); window.addEventListener('resize', wake); window.addEventListener('pointermove', look);

  return {
    // Called after every change of the HTML. scene: 'lobby', 'podium' or 'calm'
    set(next) {
      if (dead) return;
      try {
        const scene = view.scene, before = view; view = next;
        if (scene !== next.scene || !before.ready) {
          view.ready = true; mark = 0; tweens = []; rain.visible = false;
          const calm = next.scene === 'calm', a = shade.opacity, b = calm ? 0.78 : 0;
          lamps.visible = !calm; lights.forEach((l) => l.light(() => (calm ? 0.3 : 1)));
          if (calm) { room.position.x = 0; eye.x = eye.y = 0; lens(); }
          tween(0.5, (t) => { shade.opacity = a + (b - a) * t; });
          if (next.scene === 'podium') tween(0.01, () => {}, { delay: 3.6, done: () => rain.start() });
        } else view.ready = true;
        if (!resize()) { /* the size is the same */ }
        follow(false); wake();
      } catch (e) { console.error(e); fail('error'); }
    },
    dispose,
    // Pictures for the flat studio, see scripts/studio-bilder.js. Stops the studio.
    picture({ kind, color, glad, scene, rect }) {
      cancelAnimationFrame(raf); raf = 0; dead = true; eye.x = eye.y = 0;
      const only = (g) => { S.children.forEach((o) => { if (!o.isLight) o.visible = o === g; }); };
      const take = (w, h, ...window) => { R.setPixelRatio(1); R.setSize(w, h, false); lens(...window); R.render(S, cam); return canvas.toDataURL('image/png'); };
      if (kind === 'room') {
        only(room); S.background = new T.Color(C.deep);
        const calm = scene === 'calm', x = scene === 'lobby' ? 470 * U : 0;
        shade.opacity = calm ? 0.78 : 0; lamps.visible = !calm; lights.forEach((l) => l.light(() => (calm ? 0.3 : 1))); room.position.x = x * (FAR + 5) / FAR;
        return take(4000, 1250, x - 1600 * U, x + 1600 * U, LOW + 1000 * U, LOW);
      }
      S.background = null; R.setClearColor(0, 0);
      if (kind === 'title') { const p = [...parts.values()].find((q) => q.kind === 'title'); only(p.g); const r = place(rect); return take(Math.round(r.w / U * 2), Math.round(r.h / U * 2), r.x - r.w / 2, r.x + r.w / 2, r.y + r.h / 2, r.y - r.h / 2); }
      const f = person('picture'); dress(f, { color, avatar: ' ' }); f.face.visible = false; f.g.position.set(0, EYE - 1.5, 0); only(f.g);
      f.arms.forEach((a, i) => { a.rotation.z = (i ? 1 : -1) * (glad ? 2.5 : 0.35); });
      const out = take(300, 384, -1.25, 1.25, EYE + 1.6, EYE - 1.6); remove(f); return out;
    },
    info: () => ({ ...R.info.render, ...R.info.memory, ratio, scene: view.scene, figs: figs.size }),
  };
}

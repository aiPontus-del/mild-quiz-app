'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';

// How the host screen looks. '3d': the studio is drawn by lib/studio3d.js. 'flat': pictures of the
// same studio from the front, for computers that can't draw it. null: a phone held upright,
// where the studio has no room.
export const Look = createContext(null);
export const useLook = () => useContext(Look);

const KEY = 'mq_3d'; // 'off': the host turned 3D off, 'slow': this computer was too slow
const read = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
const save = (v) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) {} };
const TALL = '(orientation:portrait) and (max-width:600px)';

// state: 'off' | 'slow' | 'failed' | 'loading' | 'on'
export function useStudio() {
  const [state, setState] = useState('off');
  const [tall, setTall] = useState(false);
  useEffect(() => {
    setState(read() || 'loading');
    const m = window.matchMedia(TALL), turned = () => { setTall(m.matches); setState((s) => (s === 'on' ? 'loading' : s)); };
    turned();
    m.addEventListener('change', turned);
    return () => m.removeEventListener('change', turned);
  }, []);
  const wanted = state === 'on' || state === 'loading';
  return {
    state, tall, wanted,
    look: tall ? null : state === 'on' ? '3d' : 'flat',
    draw: wanted && !tall,
    turn: (on) => { save(on ? null : 'off'); setState(on ? 'loading' : 'off'); },
    ready: () => setState((s) => (s === 'loading' ? 'on' : s)),
    failed: (why) => { if (why === 'slow') save('slow'); setState(why === 'slow' ? 'slow' : 'failed'); },
  };
}

// The same studio as pictures. They lie under the 3D one, which can stop at any time.
export function Backdrop({ scene }) {
  return <div className="qz-back" aria-hidden="true">{['lobby', 'calm', 'podium'].map((s) => <i key={s} className={`${s}${s === scene ? ' on' : ''}`} style={{ backgroundImage: `url(/studio/${s}.webp)` }} />)}</div>;
}

// The picture itself. Nothing that goes wrong in here may reach the game.
export function Studio({ studio, scene, people }) {
  const canvas = useRef(null);
  const engine = useRef(null);
  const view = useRef(null);
  view.current = { scene, people };
  const tell = useRef(null);
  tell.current = studio;

  useEffect(() => {
    let gone = false;
    const failed = (why) => { engine.current = null; if (!gone) tell.current.failed(why); };
    (async () => {
      try {
        const [{ createStudio }] = await Promise.all([
          import('@/lib/studio3d'),
          Promise.race([document.fonts.load("40px 'Bowlby One'"), new Promise((r) => setTimeout(r, 3000))]).catch(() => {}),
        ]);
        if (gone) return;
        // ?3d=test: for automatic tests on computers without a graphics card
        const patient = new URLSearchParams(window.location.search).get('3d') === 'test';
        engine.current = createStudio(canvas.current, { still: window.matchMedia('(prefers-reduced-motion: reduce)').matches, patient, onFail: failed });
        if (patient) window.studio = engine.current; // also for scripts/studio-bilder.js
        tell.current.ready();
      } catch (e) {
        console.warn('3D-studion gick inte att starta', e);
        failed('error');
      }
    })();
    return () => { gone = true; engine.current?.dispose(); engine.current = null; };
  }, []);

  // after every change on the screen, so that the studio follows the HTML
  useEffect(() => { if (studio.state === 'on') engine.current?.set(view.current); });

  return <canvas ref={canvas} className="qz-studio" aria-hidden="true" style={{ opacity: studio.state === 'on' ? 1 : 0 }} />;
}

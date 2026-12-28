// The 4 answer shapes and their colours (our own set, deliberately NOT
// Kahoot's triangle/diamond/circle/square signature). fg is what is readable
// on the colour, edge is the darker side of the buttons on the phone.
export const SHAPES = [
  { color: '#FBEBCB', fg: '#2B1508', edge: '#C9B488', name: 'bolt', label: 'Blixt' },
  { color: '#EFA81C', fg: '#2B1508', edge: '#A86E08', name: 'star', label: 'Stjärna' },
  { color: '#C93F23', fg: '#FFFFFF', edge: '#7A2413', name: 'heart', label: 'Hjärta' },
  { color: '#2A6FC0', fg: '#FFFFFF', edge: '#17427A', name: 'hexagon', label: 'Sexhörning' },
];
// Sant and Falskt
export const YES_NO = [
  { color: '#2A6FC0', fg: '#FFFFFF', edge: '#17427A', mark: '✓' },
  { color: '#C93F23', fg: '#FFFFFF', edge: '#7A2413', mark: '✕' },
];

// Classic Kahoot scoring: 0 if wrong; up to 1000 for correct, scaled by speed.
export function scoreAnswer({ correct, timeUsedMs, timeLimitMs }) {
  if (!correct) return 0;
  const frac = Math.min(1, Math.max(0, timeUsedMs / timeLimitMs));
  return Math.round(1000 * (1 - frac / 2));
}

export function makePin() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

const NAMES = ['Nova','Pixel','Quartz','Mango','Zephyr','Comet','Indigo','Maple','Echo','Frost','Lumen','Cobalt','Wren','Juniper','Ziggy','Lark','Banjo','Mochi','Cleo','Vega'];
const PALETTE = ['#C93F23', '#2A6FC0', '#8F5D00', '#8A3B6B', '#7A2413'];

export function makePlayer(name) {
  const color = PALETTE[(name.charCodeAt(0) + name.length) % PALETTE.length];
  return { id: name + Math.random().toString(36).slice(2, 6), name, color, initial: name[0].toUpperCase(), score: 0 };
}

export const namePool = NAMES;

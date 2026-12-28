// Bygger public/assets/karta-1.json: hela världen som två SVG-banor (land och gränser).
// Källa: Natural Earth 1:50m (fri att använda) via paketet world-atlas.
// Behöver bara köras om kartan ska ändras. Byt då även nummer i filnamnet, för filen cachas länge.
//   npm install --no-save world-atlas@2 topojson-client@3 topojson-simplify@3
//   node scripts/bygg-karta.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { merge, mesh } from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';

const require = createRequire(import.meta.url);
const { project } = require('../lib/map.js');
const raw = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
const world = simplify(presimplify(raw), 0.003); // kvadratgrader
const land = world.objects.countries;

// Heltal i tiondels kartenheter, relativa steg: ungefär hälften så stor fil
const pt = ([lon, lat]) => { const p = project({ lon, lat: Math.max(-85, Math.min(85, lat)) }); return [Math.round(p.x * 10), Math.round(p.y * 10)]; };
function line(coords, close) {
  let [x, y] = pt(coords[0]);
  let d = `M${x} ${y}l`, n = 0;
  for (const c of coords.slice(1)) {
    const [nx, ny] = pt(c);
    if (nx === x && ny === y) continue;
    d += `${n ? ' ' : ''}${nx - x} ${ny - y}`; x = nx; y = ny; n++;
  }
  return n < (close ? 2 : 1) ? '' : (close ? d + 'z' : d).replace(/ -/g, '-');
}
// Rysslands östra spets ligger på andra sidan datumgränsen. Rita sådan mark i ett stycke, en gång i varje kant.
function pieces(ring) {
  let shift = 0;
  const flat = ring.map(([lon, lat], i) => { if (i) { const d = lon - ring[i - 1][0]; if (d > 180) shift -= 360; else if (d < -180) shift += 360; } return [lon + shift, lat]; });
  const lons = flat.map((p) => p[0]), out = [flat];
  if (Math.max(...lons) > 180.01) out.push(flat.map(([a, b]) => [a - 360, b]));
  if (Math.min(...lons) < -180.01) out.push(flat.map(([a, b]) => [a + 360, b]));
  return out;
}
const southOf60 = (ring) => ring.every(([, lat]) => lat < -60); // Antarktis syns aldrig
const landPath = merge(world, land.geometries).coordinates.flatMap((poly) => poly.filter((r) => !southOf60(r)).flatMap(pieces).map((r) => line(r, true))).join('');
const borderPath = mesh(world, land, (a, b) => a !== b).coordinates.map((l) => line(l, false)).join('');
writeFileSync(new URL('../public/assets/karta-1.json', import.meta.url), JSON.stringify({ land: landPath, borders: borderPath }));

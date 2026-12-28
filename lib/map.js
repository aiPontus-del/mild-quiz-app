// The map for "Pin på karta". Shared by the server, the pages and
// scripts/bygg-karta.mjs, so everyone agrees on where a place is on the map.
// Map units: the world is 3600 wide (Mercator), x to the right and y down.
const R = 3600 / (2 * Math.PI);
const rad = (deg) => (deg * Math.PI) / 180;
const project = ({ lat, lon }) => ({ x: (lon + 180) * 10, y: 1800 - R * Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2)) });
const unproject = ({ x, y }) => ({ lat: ((2 * Math.atan(Math.exp((1800 - y) / R)) - Math.PI / 2) * 180) / Math.PI, lon: x / 10 - 180 });

// zero: how many km away a guess stops giving points
const AREAS = {
  world: { name: 'Världen', west: -180, east: 180, south: -57, north: 80, zero: 10000 },
  europe: { name: 'Europa', west: -25, east: 45, south: 34, north: 71.5, zero: 2500 },
  sweden: { name: 'Sverige', west: 9, east: 26, south: 54.8, north: 69.4, zero: 1000 },
};
const areaOf = (id) => AREAS[id] || AREAS.world;

function box(id) {
  const a = areaOf(id);
  const min = project({ lat: a.north, lon: a.west }), max = project({ lat: a.south, lon: a.east });
  return { x: min.x, y: min.y, w: max.x - min.x, h: max.y - min.y };
}
function inside(id, { lat, lon }) {
  const a = areaOf(id);
  return lat >= a.south && lat <= a.north && lon >= a.west && lon <= a.east;
}
function clampTo(id, { lat, lon }) {
  const a = areaOf(id);
  const fit = (v, lo, hi) => Math.round(Math.min(hi, Math.max(lo, v)) * 1000) / 1000;
  return { lat: fit(lat, a.south, a.north), lon: fit(lon, a.west, a.east) };
}
function kmBetween(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))));
}

module.exports = { AREAS, areaOf, box, inside, clampTo, kmBetween, project, unproject };

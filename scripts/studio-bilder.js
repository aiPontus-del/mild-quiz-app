// Makes the pictures in public/studio from the 3D studio, for computers that can't draw it.
// Run again after a change of lib/studio3d.js, BRAND.name or a colour of a player or a team:
//   npm run build && npm start      (and in another window)
//   npm i --no-save playwright && npx playwright install chromium
//   node scripts/studio-bilder.js http://localhost:3000
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { TEAMS } = require('../lib/teams');

const url = process.argv[2] || 'http://localhost:3000';
const out = path.join(__dirname, '../public/studio');
const palette = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8').match(/PALETTE = \[(.*?)\]/)[1].match(/#\w{6}/g);

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const take = async (file, what, quality) => {
    await page.goto(`${url}/host?3d=test`);
    await page.waitForSelector('[data-look="3d"]', { timeout: 60000 });
    await page.waitForTimeout(2500);
    const data = await page.evaluate(async ([w, q]) => {
      if (w.kind === 'title') { const r = document.querySelector('[data-3d="title"]').getBoundingClientRect(); w.rect = { left: r.left - r.width * 0.03, top: r.top - r.height * 0.2, width: r.width * 1.06, height: r.height * 1.4 }; }
      const i = new Image(); i.src = window.studio.picture(w); await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0);
      return c.toDataURL('image/webp', q);
    }, [what, quality]);
    fs.writeFileSync(path.join(out, file), Buffer.from(data.split(',')[1], 'base64'));
    console.log(file, fs.statSync(path.join(out, file)).size);
  };
  for (const scene of ['lobby', 'calm', 'podium']) await take(`${scene}.webp`, { kind: 'room', scene }, 0.82);
  await take('namn.webp', { kind: 'title' }, 0.92);
  for (const color of new Set([...palette, ...TEAMS.map((t) => t.color)])) for (const glad of [false, true]) await take(`figur-${color.slice(1).toLowerCase()}${glad ? '-glad' : ''}.webp`, { kind: 'figure', color, glad }, 0.9);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

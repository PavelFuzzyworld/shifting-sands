// Q385: Steam store page images. Screenshots at 1920x1080 (Steam wants at least 5, 16:9, 1920x1080 or larger) of a few good moments, and the
// capsule images (the game's name over a screenshot, cut to each size Steam asks for). Writes marketing/steam/screenshots/*.png and
// marketing/steam/capsules/*.png. These are PLACEHOLDER art (Pavel may replace the capsules with real key art later).
// Run: npm run steam:shots [-- shot-name ...]   (or node tools/steam-shots.mjs; CHROME_PATH=<chrome-headless-shell> picks the browser, else Playwright's own)
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT = 'marketing/steam'
mkdirSync(`${OUT}/screenshots`, { recursive: true })
mkdirSync(`${OUT}/capsules`, { recursive: true })
mkdirSync(`${OUT}/art`, { recursive: true })
const only = process.argv.slice(2)
const server = await createServer({ server: { port: 5203 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

// Each shot: the URL query, what to do once the game is up (in the page), and how long to let it settle (ms). `view` = [yaw round from behind the ship, pitch, distance].
const SHOTS = [
  { name: '01-new-game', query: '?scene=new-game', settle: 6000 },
  { name: '02-village-tour', query: '?notitle&nointro&vessel=ship', settle: 1500, run: () => window.__spike.arrivalTour(1), until: () => { const t = window.__spike.tour(); return !t || (t.phase === 'orbit' && t.t >= 0.6 + 1.3 + 2.4) } }, // (Q620: the middle of the orbit, title full; scene time, not wall time: headless is slow)
  { name: '03-standoff', query: '?scene=battle', settle: 3500 },
  { name: '04-harbor-noon', query: '?scene=fleet-harbor&auto', settle: 2500, run: () => { window.__spike.advance(10); window.__spike.view(2.4, 0.38, 70) }, after: 2500 },
  { name: '05-village-night', query: '?scene=night-village', settle: 2500, run: () => window.__spike.view(Math.PI, 0.32, 55), after: 2500 },
  { name: '06-village-menu', query: '?scene=dock-menu', settle: 4000 },
  { name: '07-lighthouse', query: '?scene=lighthouse', settle: 3000, run: () => window.__spike.view(0.5, 0.18, 40), after: 2500 },
  { name: '08-dunes-dusk', query: '?scene=dusk&auto', settle: 2500, run: () => window.__spike.view(2.3, 0.22, 26), after: 3000 },
  // key-art backgrounds for the capsules: the 3D world only (?shot=clean), into marketing/steam/art/
  { name: 'art-dusk', art: true, query: '?scene=dusk&auto', settle: 2500, run: () => window.__spike.view(2.6, 0.12, 30), after: 3000 },
  { name: 'art-night', art: true, query: '?scene=night-village', settle: 2500, run: () => window.__spike.view(Math.PI * 0.85, 0.22, 48), after: 2500 },
  { name: 'art-harbor', art: true, query: '?scene=fleet-harbor&auto', settle: 2500, run: () => { window.__spike.advance(10); window.__spike.view(2.4, 0.3, 60) }, after: 2500 },
]

for (const s of SHOTS) {
  if (only.length && !only.includes(s.name)) continue
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((fresh) => { navigator.getGamepads = () => []; if (fresh && !sessionStorage.getItem('steamShot')) { localStorage.clear(); sessionStorage.setItem('steamShot', '1') } }, !!s.fresh)
  await page.goto(`${base}${s.query}&shot${s.art ? '=clean' : ''}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(s.settle)
  if (s.run) { await page.evaluate(s.run); if (s.until) await page.waitForFunction(s.until, null, { timeout: 120000, polling: 16 }); else await page.waitForTimeout(s.after ?? 1500) }
  await page.screenshot({ path: `${OUT}/${s.art ? 'art' : 'screenshots'}/${s.name}.png` })
  console.log('shot', s.name, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}

// Capsules: the name in big letters over a screenshot, at each Steam size [file, width, height, title size as a share of the height, title position].
// Sizes from the Steamworks docs (Store Graphical Assets): header 920x430, small 462x174, main 1232x706, vertical 748x896; library capsule 600x900, library header 920x430, library hero 3840x1240 (no text), library logo 1280x720 (text only, transparent).
const CAPS = [
  ['header-capsule', 920, 430, 0.2, 'low', 'art-dusk'],
  ['small-capsule', 462, 174, 0.3, 'center', 'art-dusk'],
  ['main-capsule', 1232, 706, 0.16, 'low', 'art-dusk'],
  ['vertical-capsule', 748, 896, 0.13, 'low2', 'art-night'],
  ['library-capsule', 600, 900, 0.12, 'low2', 'art-night'],
  ['library-header', 920, 430, 0.2, 'low', 'art-harbor'],
  ['library-hero', 3840, 1240, 0, 'none', 'art-harbor'],
  ['library-logo', 1280, 720, 0.28, 'logo', null],
]
const FONT = `data:font/woff2;base64,${readFileSync('public/assets/fonts/special-elite-latin-400-normal.woff2').toString('base64')}` // (Q682: the capsules' font, embedded: the page has no address to load it from)
const img = (n) => `data:image/png;base64,${readFileSync(`${OUT}/art/${n}.png`).toString('base64')}`
for (const [file, w, h, k, where, bg] of CAPS) {
  if (only.length && !only.includes(file)) continue
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  // Q682 (Pavel 2026-11-24): the name is set in Special Elite (one weight, 400), 1.05 x the old size, but never wider than 90 % of the picture: its letters are about 0.62 em wide (14 letters in a line, 8 in a two-line capsule).
  const px = Math.round(Math.min(h * k * 1.05, (w * 0.9) / (where === 'low2' ? 5 : 8.7)))
  const title = where === 'none' ? '' : `<div class="t ${where === 'low2' ? 'low' : where}">${where === 'low2' ? 'Shifting<br>Sands' : 'Shifting Sands'}</div>` // (tall capsules: two lines, bigger)
  await page.setContent(`<!doctype html><html><head><style>
    @font-face{font-family:"Special Elite";font-weight:400;src:url(${FONT}) format("woff2")}
    html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${bg ? '#1b1308' : 'transparent'}}
    .bg{position:absolute;inset:0;background:url(${bg ? img(bg) : ''}) center/cover no-repeat}
    .shade{position:absolute;inset:0;background:linear-gradient(to top, rgba(20,12,4,.65), rgba(20,12,4,0) 55%)}
    .t{position:absolute;left:0;right:0;text-align:center;font:400 ${px}px "Special Elite", Georgia, serif;color:#fff3d6;letter-spacing:.02em;
       text-shadow:0 ${Math.max(2, px * 0.06)}px ${Math.max(4, px * 0.18)}px rgba(0,0,0,.75), 0 0 ${Math.max(2, px * 0.05)}px #3a2410, 0 0 ${Math.max(3, px * 0.09)}px rgba(58,36,16,.8)}
    .center{top:50%;transform:translateY(-50%)} .low{bottom:${Math.round(h * 0.08)}px} .logo{top:50%;transform:translateY(-50%)}
  </style></head><body>${bg ? '<div class="bg"></div>' : ''}${bg && where !== 'none' ? '<div class="shade"></div>' : ''}${title}</body></html>`)
  await page.evaluate(() => document.fonts.ready) // (Q682: the font is a data URI; wait for it)
  await page.waitForTimeout(200)
  await page.screenshot({ path: `${OUT}/capsules/${file}.png`, omitBackground: !bg })
  console.log('capsule', file, `${w}x${h}`)
  await page.close()
}
await browser.close()
await server.close()

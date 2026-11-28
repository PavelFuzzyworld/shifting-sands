// Q385 / Q430: the store images. The shots are DATA in marketing/shots.json (which shot, at which size, for which store: Steam's 1920x1080
// screenshots and capsule art, itch's screenshots); this tool takes each shot once per size and copies it to every store that wants it, then
// cuts the capsule images (the game's name over an art shot: Steam's sizes into marketing/steam/capsules/, the itch-cover* candidates into marketing/itch/).
// The capsules are PLACEHOLDER art (Pavel may replace them with real key art later); the itch-cover* entries are candidate itch covers (marketing/itch/).
// Run: npm run shots [-- [--store steam|itch] [name ...]]   (npm run steam:shots = --store steam; CHROME_PATH=<chrome-headless-shell> picks the browser, else Playwright's own)
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const SPEC = JSON.parse(readFileSync('marketing/shots.json', 'utf8'))
const args = process.argv.slice(2), si = args.indexOf('--store'), storeArg = si >= 0 ? args[si + 1] : undefined
if (si >= 0 && (!storeArg || storeArg.startsWith('-'))) throw new Error(`--store needs a store name (${Object.keys(SPEC.stores).join(', ')})`)
const only = args.filter((a, i) => si < 0 || (i !== si && i !== si + 1))
const stores = Object.entries(SPEC.stores).filter(([k]) => !storeArg || k === storeArg)
if (storeArg && !stores.length) throw new Error(`no store '${storeArg}' in marketing/shots.json (${Object.keys(SPEC.stores).join(', ')})`)
for (const n of only) if (!SPEC.shots[n] && !SPEC.capsules[n]) throw new Error(`no shot or capsule '${n}' in marketing/shots.json`)

// The work: every (shot, size) a chosen store wants, each with the files it goes to.
const jobs = new Map()
for (const [, st] of stores) for (const [list, dir] of [[st.shots ?? [], st.dir], [st.art ?? [], st.artDir]]) for (const name of list) {
  if (only.length && !only.includes(name)) continue
  if (!SPEC.shots[name]) throw new Error(`store lists '${name}', which marketing/shots.json does not describe`)
  const key = `${name}@${st.width}x${st.height}`
  if (!jobs.has(key)) jobs.set(key, { name, shot: SPEC.shots[name], width: st.width, height: st.height, out: [] })
  mkdirSync(dir, { recursive: true }); jobs.get(key).out.push(`${dir}/${name}.png`)
}

const server = await createServer({ server: { port: 5203 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

for (const { name, shot: s, width, height, out } of jobs.values()) {
  const page = await browser.newPage({ viewport: { width, height } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((fresh) => { navigator.getGamepads = () => []; if (fresh && !sessionStorage.getItem('storeShot')) { localStorage.clear(); sessionStorage.setItem('storeShot', '1') } }, !!s.fresh)
  await page.goto(`${base}${s.query}&shot${s.art ? '=clean' : ''}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(s.settle ?? 2500)
  if (s.steps?.length) {
    for (const st of s.steps) {
      if (st.advance !== undefined) await page.evaluate((t) => window.__spike.advance(t), st.advance)
      else if (st.view) await page.evaluate((v) => window.__spike.view(v[0], v[1], v[2]), st.view)
      else if (st.tour !== undefined) {
        await page.evaluate((n) => window.__spike.arrivalTour(n), st.tour)
        await page.waitForFunction((at) => { const t = window.__spike.tour(); return !t || (t.phase === 'orbit' && t.t >= at) }, st.orbitAt ?? 0, { timeout: 120000, polling: 16 })
      } else if (st.wait !== undefined) await page.waitForTimeout(st.wait)
      else throw new Error(`${name}: unknown step ${JSON.stringify(st)}`)
    }
    if (!s.steps.some((st) => st.tour !== undefined)) await page.waitForTimeout(s.after ?? 1500)
  }
  await page.screenshot({ path: out[0] })
  for (const f of out.slice(1)) copyFileSync(out[0], f)
  console.log('shot', name, `${width}x${height}`, '->', out.join(', '), errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}

// Capsules (made when the store is steam or none is given; the itch-cover* ones too): [width, height, title size as a share of the height, title place, background art] from marketing/shots.json.
const OUT = 'marketing/steam', ART = SPEC.stores.steam.artDir // (the capsules read the art where the steam store writes it)
const CAPS = !storeArg || storeArg === 'steam' ? Object.entries(SPEC.capsules).filter(([k]) => !k.startsWith('_')).map(([file, c]) => [file, ...c]) : []
if (CAPS.length) mkdirSync(`${OUT}/capsules`, { recursive: true })
const FONT = `data:font/woff2;base64,${readFileSync('public/assets/fonts/special-elite-latin-400-normal.woff2').toString('base64')}` // (Q682: the capsules' font, embedded: the page has no address to load it from)
const img = (n) => `data:image/png;base64,${readFileSync(`${ART}/${n}.png`).toString('base64')}`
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
  await page.screenshot({ path: file.startsWith('itch-') ? `marketing/itch/${file}.png` : `${OUT}/capsules/${file}.png`, omitBackground: !bg }) // (the itch-cover* candidates go to marketing/itch/)
  console.log('capsule', file, `${w}x${h}`)
  await page.close()
}
if (!jobs.size && !CAPS.some(([f]) => !only.length || only.includes(f))) console.warn(`nothing matched: no store${storeArg ? ` '${storeArg}'` : ''} wants ${only.join(', ')} (see marketing/shots.json)`)
await browser.close()
await server.close()

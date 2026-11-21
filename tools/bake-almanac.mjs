// Bakes the Almanac pictures (Q576): for every Almanac entry a staged shot FROM THE GAME ("scene in the world") written as .almanac/<id>.jpg (640x400 JPEG; git-ignored build output).
// `npm run build` runs this first, so the pictures always show the latest game; the Vite plugin (tools/almanacPictures.ts) puts them into the build at assets/almanac/ and builds the review page
// almanac-pictures/. The STAGING table (which scene, camera, time of day) is in tools/almanacPictures.ts. Each picture is CHECKED: a page / console error during its scene, a scene that does not
// exist, or a nearly blank image fails the run (exit 1, naming the entry). A contact sheet of all of them goes to screenshots/almanac/ (dated name) each run.
// The renders are of the game's own CC0 Kenney models (docs/art-provenance.md). Headless Chrome: CHROME_PATH, else Playwright's own, else the cached headless shell. In fw CI (FUZZYWORLD_CI) the bake
// is SKIPPED with a warning (no Chrome there): the build then ships without pictures and the Almanac shows its text full width.
// Run: node tools/bake-almanac.mjs [id ...]   (ids = bake only those)   Env: ALMANAC_OUT=<dir> (default .almanac), ALMANAC_Q=<jpeg quality 0-1, default 0.78>,
// ALMANAC_JOBS=<headless browsers at once; default half the CPU cores, at most 4, never more than there are pictures>
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, homedir } from 'node:os'
import { join } from 'node:path'
import { execSync } from 'node:child_process'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const t0 = Date.now()
if (process.env.FUZZYWORLD_CI) { console.warn('bake-almanac: SKIPPED in CI (no headless Chrome there); the build ships without Almanac pictures.'); process.exit(0) }

/** The headless Chrome to use: CHROME_PATH, Playwright's own browser, else the newest cached headless shell (what the other tools use). */
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  try { const p = chromium.executablePath(); if (p && existsSync(p)) return p } catch { /* not installed */ }
  for (const root of [join(homedir(), 'Library/Caches/ms-playwright'), join(homedir(), '.cache/ms-playwright')]) {
    if (!existsSync(root)) continue
    for (const d of readdirSync(root).filter((n) => n.startsWith('chromium_headless_shell-')).sort().reverse()) {
      for (const sub of ['chrome-headless-shell-mac-arm64/chrome-headless-shell', 'chrome-headless-shell-mac-x64/chrome-headless-shell', 'chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell']) {
        const f = join(root, d, sub)
        if (existsSync(f)) return f
      }
    }
  }
  return undefined
}
const chrome = findChrome()
if (!chrome) { console.error('bake-almanac: no headless Chrome found (set CHROME_PATH, or run `npx playwright install chromium`)'); process.exit(1) }

const out = process.env.ALMANAC_OUT ?? '.almanac'
const quality = Number(process.env.ALMANAC_Q ?? 0.78)
const server = await createServer({ server: { port: 5576 }, logLevel: 'error' })
await server.listen()
const { STAGING, PICTURE, blankReason } = await server.ssrLoadModule('/tools/almanacPictures.ts')
const { sceneByName } = await server.ssrLoadModule('/src/sim/testScenes.ts')
const { ALMANAC_TEXT } = await server.ssrLoadModule('/src/content/almanac.ts')
const all = Object.keys(STAGING)
const ids = process.argv.slice(2).length ? process.argv.slice(2) : all
for (const id of ids) if (!STAGING[id]) { console.error(`bake-almanac: unknown entry '${id}' (known: ${all.join(', ')})`); await server.close(); process.exit(1) }
mkdirSync(out, { recursive: true })
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
{ // (warm the dev server: four cold page loads at once can hit Vite's dependency optimizer reload and fail)
  const w = await fetch(base).catch(() => undefined); await w?.text()
  await server.warmupRequest?.('/src/main.ts').catch(() => {}); await fetch(`${base}src/main.ts`).then((r) => r.text()).catch(() => {})
}
const jobs = Math.max(1, Math.min(ids.length, Math.floor(Number(process.env.ALMANAC_JOBS)) || Math.min(4, Math.max(1, Math.floor(cpus().length / 2))))) // (one page at a time is slow under software GL: a pool of browsers, each rendering one scene)
const launchArgs = { executablePath: chrome, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }
const launched = await Promise.allSettled(Array.from({ length: jobs + 1 }, () => chromium.launch(launchArgs))) // (the last one only converts the shots, so a crashed renderer is not blamed for the conversions)
const browsers = launched.filter((r) => r.status === 'fulfilled').map((r) => r.value)
const closeAll = () => Promise.allSettled(browsers.map((b) => b.close()))
if (browsers.length < jobs + 1) { console.error(`bake-almanac: could not start ${jobs + 1} headless browsers (${launched.find((r) => r.status === 'rejected')?.reason?.message})`); await closeAll(); await server.close(); process.exit(1) }
const composerBrowser = browsers.pop()
const composer = await composerBrowser.newPage()
await composer.setContent('<canvas id="c"></canvas>')
/** PNG buffer -> { jpeg: Buffer (PICTURE size), px: RGBA of a small copy } through a page canvas (no image library, the same on every platform). */
const convert = async (png) => {
  const r = await composer.evaluate(async ({ url, w, h, cw, ch, q }) => {
    const img = new Image(); img.src = url; await img.decode()
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h)
    const s = document.createElement('canvas'); s.width = cw; s.height = ch
    const sg = s.getContext('2d'); sg.drawImage(c, 0, 0, cw, ch)
    return { jpeg: c.toDataURL('image/jpeg', q).split(',')[1], px: Array.from(sg.getImageData(0, 0, cw, ch).data) }
  }, { url: `data:image/png;base64,${png.toString('base64')}`, w: PICTURE.w, h: PICTURE.h, cw: PICTURE.checkW, ch: PICTURE.checkH, q: quality })
  return { jpeg: Buffer.from(r.jpeg, 'base64'), px: r.px }
}
const problems = []
const done = []
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
let stamps = {}
try { stamps = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')).pictures ?? {} } catch { /* first bake */ } // (per picture: when it was last baked, so a partial bake does not claim the old ones are new)
/** Stage, shoot and check one entry in `browser`. Returns its problems (messages) and, when it got as far as a picture, { id, title, jpeg }; a good picture is written and stamped, a broken one is not (it is still on the contact sheet). */
async function bakeOne(browser, id) {
  const st = STAGING[id], problems = [], fail = (m) => problems.push(`${id} (${st.scene}): ${m}`)
  if (!sceneByName(st.scene)) { fail(`the scene '${st.scene}' does not exist (src/sim/testScenes.ts)`); return { problems } }
  const errs = []
  let item, page
  try {
    page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errs.push(`page error: ${e.message}`))
    page.on('console', (m) => { if (m.type() === 'error') errs.push(`console error: ${m.text()}`) })
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${st.scene}&auto&nointro&shot=clean`) // (?shot=clean: nothing over the world; ?shot: no messages)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    await page.evaluate((s) => window.__spike.advance(s), st.adv)
    await page.evaluate(() => window.__spike.setControls(false))
    if (st.tod !== undefined) await page.evaluate((t) => window.__spike.setTime(t), st.tod)
    await page.addStyleTag({ content: 'div[style*="z-index:99999"]{display:none!important}' }) // (the dev server's "new version ready" banner)
    const f = st.js ? await page.evaluate(`(async () => { const s = window.__spike; let f = null; ${st.js}; return f })()`) : null
    if (f) await page.evaluate((p) => window.__spike.focus(...p), f)
    if (st.view) await page.evaluate((v) => window.__spike.view(...v), st.view)
    await page.waitForTimeout(st.wait ?? 2500)
    const { jpeg, px } = await convert(await page.screenshot()).catch((e) => { throw new Error(`convert failed: ${e.message}`) })
    if (errs.length) fail(errs.slice(0, 3).join(' | '))
    const blank = blankReason(px)
    if (blank) fail(blank)
    if (!errs.length && !blank) { writeFileSync(join(out, `${id}.jpg`), jpeg); stamps[id] = stamp } // (review fix: a broken picture never replaces the last good one; it is still on the contact sheet to look at)
    item = { id, title: ALMANAC_TEXT[id].title + (errs.length || blank ? ' (BROKEN, not kept)' : ''), jpeg }
    console.log(id.padEnd(11), st.scene.padEnd(16), `${Math.round(jpeg.length / 1024)} KB`)
  } catch (e) { fail(`the scene failed to stage: ${e.message}`) }
  await page?.close().catch(() => {})
  return { problems, item }
}
try {
const results = new Map()
const queue = [...ids]
await Promise.all(browsers.map(async (browser) => { for (let id = queue.shift(); id !== undefined; id = queue.shift()) results.set(id, await bakeOne(browser, id)) }))
for (const id of ids) { const r = results.get(id); problems.push(...r.problems); if (r.item) done.push(r.item) } // (in table order, whatever finished first)
// the manifest (the review page shows it) and a contact sheet of what was baked now (screenshots/almanac/, dated)
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
let build = 'unknown'
try { build = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() + (execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() ? '-dirty' : '') } catch { /* no git */ }
var haveAll = all.every((id) => existsSync(join(out, `${id}.jpg`)))
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ version, build, baked: stamp, pictures: stamps }))
for (const id of all) if (!done.some((d) => d.id === id) && existsSync(join(out, `${id}.jpg`))) done.push({ id, title: ALMANAC_TEXT[id].title, jpeg: readFileSync(join(out, `${id}.jpg`)), old: true }) // (a partial bake: the sheet shows every picture there is)
done.sort((a, b) => all.indexOf(a.id) - all.indexOf(b.id))
if (done.length) {
  const cols = 4, cw = 320, chh = 200, rows = Math.ceil(done.length / cols)
  const sheet = await composer.evaluate(async ({ items, cols, cw, chh, rows }) => {
    const c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * (chh + 22)
    const g = c.getContext('2d'); g.fillStyle = '#1d1a16'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#eadfc8'; g.font = '14px sans-serif'
    for (const [i, it] of items.entries()) {
      const img = new Image(); img.src = `data:image/jpeg;base64,${it.b64}`; await img.decode()
      const x = (i % cols) * cw, y = Math.floor(i / cols) * (chh + 22)
      g.drawImage(img, x, y + 20, cw - 4, chh); g.fillText(it.title, x + 4, y + 14)
    }
    return c.toDataURL('image/png').split(',')[1]
  }, { items: done.map((d) => ({ title: d.title, b64: d.jpeg.toString('base64') })), cols, cw, chh, rows })
  mkdirSync('screenshots/almanac', { recursive: true })
  const sheetFile = shotPath('screenshots/almanac/contact.png')
  writeFileSync(sheetFile, Buffer.from(sheet, 'base64'))
  console.log(`contact sheet: ${sheetFile}`)
}
} finally {
  await Promise.allSettled([closeAll(), composerBrowser.close()])
  await server.close()
}
const secs = ((Date.now() - t0) / 1000).toFixed(1)
if (problems.length) {
  console.error(`\nbake-almanac: ${problems.length} picture(s) BROKEN (fix the staging in tools/almanacPictures.ts, or the scene):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log(`bake-almanac: ${done.filter((d) => !d.old).length} picture(s) baked in ${secs} s (${jobs} browser${jobs > 1 ? 's' : ''} at once)${haveAll ? '' : ' (not every entry has a picture yet)'}; total ${Math.round(done.reduce((n, d) => n + d.jpeg.length, 0) / 1024)} KB`)

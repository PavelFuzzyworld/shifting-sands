// Q814 / Q815 screenshots (Pavel 2026-11-30: the spyglass's hand-held sway and depth of field): the glass aimed at a NEAR thing and at a FAR thing, each without the effects (the "before") and with them, and a few frames of the sway.
// @@/<date>-<scene>-{near,far}-{off,on}.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q814-shots.mjs [scene]   (default scene: trophy-marina)
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'
import { mkdirSync } from 'node:fs'

const DIR = process.env.SHOT_DIR ?? 'screenshots/q814-q815'
mkdirSync(DIR, { recursive: true })
const scene = process.argv[2] ?? 'trophy-marina'
const server = await createServer({ server: { port: 5233 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?scene=${scene}&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
await page.waitForTimeout(4000)
await page.evaluate(() => window.__spike.openGlassNow())
await page.waitForTimeout(2500)
const g = await page.evaluate(() => { const s = window.__spike.glass(); return { eye: s.eye, cands: s.cands } })
const withD = g.cands.map((c) => ({ ...c, d: Math.hypot(c.x - g.eye.x, c.z - g.eye.z) })).filter((c) => c.d > 25).sort((a, b) => a.d - b.d)
console.log('candidates', withD.map((c) => `${c.key}@${Math.round(c.d)}`).join(' '))
const out = {}
for (const [label, c] of [['near', withD[0]], ['far', withD.filter((c) => c.d < (Number(process.env.FAR_MAX) || 1e9)).slice(-1)[0]]]) {
  if (!c) continue
  await page.evaluate((c) => { window.__spike.aimGlassAt(c.x, c.y, c.z); window.__spike.glassZoomTo(3) }, c)
  for (const off of [true, false]) {
    await page.evaluate((o) => window.__spike.glassFxOff(o), off)
    await page.waitForTimeout(2500)
    out[`${label}-${off ? 'off' : 'on'}`] = await page.evaluate(() => { const f = window.__spike.glassFx(); return { focus: Math.round(f.focus), target: Math.round(f.target), blur: f.values?.blur, sway: f.values && [f.values.swayX, f.values.swayY], centre: f.centre } })
    await page.screenshot({ path: shotPath(`${DIR}/${scene}-${label}-${off ? 'off' : 'on'}.png`) })
  }
}
console.log(JSON.stringify(out, null, 1), errors)
await browser.close(); await server.close()

// Q818 (Pavel 2026-11-30: "rendering isn't tied to the player vessel, but rather to the camera"): the world streams in round a far view anchor too. A/B of a sight of a far place:
// the ship 700 m from the pirate base, __spike.sightBase(), the picture while the scene circles the base, with the far anchor (A) and with ?viewfocus=off (B, the old ship-only streaming).
// Prints __spike.viewFocus() (far anchor, chunks, tiles, solid tiles, villages, pending) in normal sailing, during the sight and after it (the ship's area stays loaded; the far anchor lingers, then goes).
// Writes screenshots/q818/<date>-*.png (shotPath). Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/view-focus-shots.mjs     (S5 adds the spyglass, far village and return-frame cases)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q818', { recursive: true })
const server = await createServer({ server: { port: 5818 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const out = {}
const open = async (query) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  return page
}
const counts = (page) => page.evaluate(() => window.__spike.viewFocus())
const settle = async (page, ms = 20000) => { // until nothing is left to build
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { const c = await counts(page); if (c.pending === 0) return c; await page.waitForTimeout(250) }
  return counts(page)
}

for (const [tag, query] of [['A-viewfocus', ''], ['B-off', '&viewfocus=off']]) {
  const page = await open(`?seed=1&notitle&nointro${query}`)
  await page.waitForTimeout(4000)
  const spot = (await page.evaluate(() => window.__spike.base())).spot
  // 700 m from the base, towards the middle of the world (or the other way if the base is at the middle)
  let dx = -spot.x, dz = -spot.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l
  const to = { x: spot.x + dx * 700, z: spot.z + dz * 700 }
  const heading = Math.atan2(-dx, -dz) // facing away from the base: the camera swings round to it in the scene
  await page.evaluate((t) => window.__spike.setTime(150), 0)
  await page.evaluate((t) => window.__spike.teleport(t.x, t.z, t.h, false), { ...to, h: heading })
  await page.waitForTimeout(1500)
  out[`${tag}:sailing`] = { at: [Math.round(to.x), Math.round(to.z)], base: [spot.x, spot.z], ...(await settle(page)) }
  await page.evaluate(() => window.__spike.sightBase())
  let hold
  const t0 = Date.now()
  while (Date.now() - t0 < 60000) { // the scene holds, flies in, then circles the base: the picture is taken while it circles
    const s = await page.evaluate(() => window.__spike.sight())
    if (!s) break
    if (s.phase === 'orbit') { hold = s; break }
    await page.waitForTimeout(300)
  }
  out[`${tag}:sight:phase`] = hold?.phase ?? 'none'
  await page.waitForTimeout(3500) // the far chunks / tiles come a few a frame
  out[`${tag}:sight`] = await counts(page)
  await page.screenshot({ path: shotPath(`screenshots/q818/${tag}-sight-orbit.png`) })
  // after the sight: the ship's area is still there, the far anchor lingers 2 s, then goes and its chunks / tiles are let go
  for (let i = 0; i < 200; i++) { if (!(await page.evaluate(() => window.__spike.sight()))) break; await page.waitForTimeout(500) }
  out[`${tag}:after-sight`] = await counts(page)
  await page.waitForTimeout(4000)
  out[`${tag}:after+4s`] = await counts(page)
  await page.context().close()
}
for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v))
console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no page errors')
await browser.close(); await server.close()

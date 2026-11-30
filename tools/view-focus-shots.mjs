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
const ALL_ENTRIES = (await server.ssrLoadModule('/src/sim/almanac.ts')).ALMANAC_ORDER
const open = async (query) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript((entries) => { navigator.getGamepads = () => []; try { localStorage.clear(); localStorage.setItem('shifting-sands:dev:piratePeace', '1'); localStorage.setItem('shifting-sands:almanac:v1:seed1', JSON.stringify({ v: 1, u: entries, n: [] })) } catch {} }, [...ALL_ENTRIES]) // (every Almanac entry already known: no "new entry" notice over the shot)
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

// S2 night case (--night): the render centre follows the camera, so the lights follow it too. The ship 700 m from a lit lighthouse (beyond its 600 m light range), the camera aimed at the tower (__spike.aimView):
// with the follow (A) its light pool lies on the ground round the tower; with ?viewfocus=off (B) the render centre stays on the ship and the pool is off. Prints viewFocus().centre.
// --night-village: the same at a VILLAGE 450 m away (its lanterns, wall torches and real light; the nearest village to the middle of the world; VILLAGE=<index> picks another).
const villageCase = process.argv.includes('--night-village')
const vill = villageCase ? (await server.ssrLoadModule('/src/sim/world.ts')).getWorld(1).villages.map((v) => v.village) : []
if (process.argv.includes('--night') || villageCase) {
  for (const [tag, query] of villageCase ? [['A-night-village', ''], ['B-night-village-off', '&viewfocus=off']] : [['A-night', ''], ['B-night-off', '&viewfocus=off']]) {
    const page = await open(`?seed=1&notitle&nointro&utopia${query}`) // (utopia, dev only: every lighthouse lit)
    await page.waitForTimeout(4000)
    await page.evaluate((t) => window.__spike.setTime(t), Number(process.env.TOD ?? 426))
    const lh = villageCase ? { x: vill[Number(process.env.VILLAGE ?? 0)].cx, z: vill[Number(process.env.VILLAGE ?? 0)].cz, lit: true } : (await page.evaluate(() => window.__spike.lighthouses())).find((l) => l.lit && !l.broken) ?? (await page.evaluate(() => window.__spike.lighthouses()))[0]
    const ang = Number(process.env.BEARING ?? 0) // (radians off the line to the middle of the world: another bearing if a rock stands at the ship)
    let dx = -lh.x, dz = -lh.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l
    ;[dx, dz] = [dx * Math.cos(ang) - dz * Math.sin(ang), dx * Math.sin(ang) + dz * Math.cos(ang)]
    const dist = villageCase ? 450 : 700, to = { x: lh.x + dx * dist, z: lh.z + dz * dist }
    await page.evaluate((t) => window.__spike.teleport(t.x, t.z, Math.atan2(-t.dx, -t.dz), false), { ...to, dx, dz })
    for (let i = 0; i < 30; i++) { // a first sight (or the village tour) near the ship takes the camera (and, being a sight scene, wins over the look-at: the far anchor then follows IT): skip it first
      await page.waitForTimeout(500)
      if (!(await page.evaluate(() => window.__spike.sight() || window.__spike.camNow().tour))) break
      await page.keyboard.press('Backspace')
    }
    await page.evaluate(() => window.__spike.view(0, 0.12, 40))
    await page.evaluate((t) => window.__spike.aimView(t.x, t.z), lh)
    await page.waitForTimeout(6000)
    out[`${tag}:early`] = await counts(page)
    out[`${tag}:sight`] = await page.evaluate(() => [window.__spike.sight(), window.__spike.camNow().tour])
    out[`${tag}:target`] = { lit: lh.lit, at: [Math.round(lh.x), Math.round(lh.z)], ship: [Math.round(to.x), Math.round(to.z)], ...(await settle(page)) }
    await page.screenshot({ path: shotPath(`screenshots/q818/${tag}-${villageCase ? 'village' : 'lighthouse'}.png`) })
    await page.context().close()
  }
  for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v))
  console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no page errors')
  await browser.close(); await server.close(); process.exit(0)
}
for (const [tag, query, tod] of [['A-viewfocus', '', 150], ['B-off', '&viewfocus=off', 150]]) {
  const page = await open(`?seed=1&notitle&nointro${query}`)
  await page.waitForTimeout(4000)
  const spot = (await page.evaluate(() => window.__spike.base())).spot
  // 700 m from the base, towards the middle of the world (or the other way if the base is at the middle)
  let dx = -spot.x, dz = -spot.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l
  const to = { x: spot.x + dx * 700, z: spot.z + dz * 700 }
  const heading = Math.atan2(-dx, -dz) // facing away from the base: the camera swings round to it in the scene
  await page.evaluate((t) => window.__spike.setTime(t), tod)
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
  for (let i = 0; i < 200; i++) { if (!(await page.evaluate(() => window.__spike.sight() || window.__spike.camNow().tour))) break; await page.waitForTimeout(500) }
  out[`${tag}:after-sight`] = await counts(page)
  await page.waitForTimeout(4000)
  out[`${tag}:after+4s`] = await counts(page)
  await page.context().close()
}
for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v))
console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no page errors')
await browser.close(); await server.close()

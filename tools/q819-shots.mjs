// Q819 (Pavel 2026-11-30: smooth the far trade ships' 0.5 s steps when a running-time cinematic shows them): A/B of far traders, smoothed vs the old gate.
// A = smoothed far traders (default), B = ?smooth=off (the old gate: a trader is drawn only within fullRange of the ship).
// A trader is picked, the ship put DIST (900) m off (beyond fullRange), the camera aimed at it; the world is stepped 600 x 1/60 s and the stepped (traffic()) and drawn (fleet()) positions are compared per tick, then 6 screenshots 0.25 s of world time apart (screenshots/q819/<date>-*.png).
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q819-shots.mjs     (DIST=900)
// --ending [U]: the ending's flight instead (startBaseEnding('tour'), endingSeek(U), default 0.3): one shot + the traders near the camera (the ship is parked at the base, every harbor's ships are coarse), WAIT=15000 ms after the seek.
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q819', { recursive: true })
const server = await createServer({ server: { port: 5819 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const skipFirst = async (page) => { // (a first sight or a tour near the ship takes the camera: skip it)
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500)
    if (!(await page.evaluate(() => window.__spike.sight() || window.__spike.camNow().tour))) break
    await page.keyboard.press('Backspace')
  }
}
if (process.argv.includes('--ending')) {
  const u = Number(process.argv[process.argv.indexOf('--ending') + 1] ?? 0.3) || 0.3
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(`${base}?seed=1&notitle&nointro&vessel=shipLarge`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  await page.waitForTimeout(4000)
  await page.evaluate((u) => { window.__spike.startBaseEnding('tour'); window.__spike.endingSeek(u) }, u)
  await page.waitForTimeout(Number(process.env.WAIT ?? 15000))
  if (process.env.HARBOR) { // scan the tour for the moment the camera is nearest a village (any), then shoot there
    const vs = (await server.ssrLoadModule('/src/sim/world.ts')).getWorld(1).villages.map((v) => [v.village.cx, v.village.cz])
    let best = { d: 1e9, u }
    for (let k = 0; k < 40; k++) {
      const uu = 0.05 + k * 0.022
      const c = await page.evaluate((x) => { window.__spike.endingSeek(x); return window.__spike.camNow().pos }, uu)
      await page.waitForTimeout(300)
      const c2 = await page.evaluate(() => window.__spike.camNow().pos)
      const d = Math.min(...vs.map(([x, z]) => Math.hypot(x - c2[0], z - c2[2])))
      if (d < best.d) best = { d, u: uu }
    }
    console.log('nearest village moment', JSON.stringify(best))
    await page.evaluate((x) => window.__spike.endingSeek(x), best.u)
    await page.waitForTimeout(6000)
  }
  const near = await page.evaluate(() => { const sp = window.__spike, c = sp.camNow().pos; return { cam: c.map(Math.round), phase: sp.endingPhase(), fleet: sp.fleet().map((f) => ({ id: f.id, hull: f.hull, d: Math.round(Math.hypot(f.x - c[0], f.z - c[2])) })).filter((f) => f.d < 400).sort((a, b) => a.d - b.d).slice(0, 8) } })
  console.log('ending', u, JSON.stringify(near))
  await page.screenshot({ path: shotPath(`screenshots/q819/ending-${String(u).replace('.', '_')}.png`) })
  await ctx.close(); await browser.close(); await server.close()
  console.log('errors', errors)
  process.exit(0)
}
for (const [label, query] of [['A-smooth', ''], ['B-gate', '&smooth=off']]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(`${base}?seed=1&notitle&nointro&utopia&vessel=shipLarge${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  await page.waitForTimeout(4000)
  // a trader cruising: put the ship DIST m off (beyond fullRange), look at the trader, step the world 1/60 s at a time and log drawn vs stepped
  const pick = await page.evaluate((DIST) => {
    window.__spike.advance(90)
    const tr = window.__spike.traffic(), i = tr.states.findIndex((s, k) => s.speed > 2 && tr.ships[k])
    if (i < 0) return { err: JSON.stringify({ n: tr.ships.length, s: tr.states.slice(0, 5), p: tr.ships.slice(0, 2) }) }
    const p = tr.ships[i], d = Math.hypot(p.x, p.z) || 1, to = { x: p.x - (p.x / d) * DIST, z: p.z - (p.z / d) * DIST }
    window.__spike.teleport(to.x, to.z, Math.atan2(p.x, p.z) + Math.PI, false)
    return { id: tr.states[i].id, i, ship: to, at: [p.x, p.z] }
  }, Number(process.env.DIST ?? 900))
  if (pick.err) { console.log(pick.err); break }
  await skipFirst(page)
  await page.evaluate((pk) => { window.__spike.view(0, 0.12, 40); window.__spike.aimView(pk.at[0], pk.at[1]) }, pick)
  await page.waitForTimeout(4000)
  const res = await page.evaluate((pk) => {
    const sp = window.__spike, rows = []
    for (let k = 0; k < 600; k++) {
      sp.advance(1 / 60)
      const tr = sp.traffic(), a = tr.ships[pk.i], d = sp.fleet().find((f) => f.id === pk.id)
      rows.push({ a: [a.x, a.z], d: d ? [d.x, d.z] : null })
    }
    const mv = (key) => { const o = []; for (let k = 1; k < rows.length; k++) if (rows[k][key] && rows[k - 1][key]) o.push(Math.hypot(rows[k][key][0] - rows[k - 1][key][0], rows[k][key][1] - rows[k - 1][key][1])); return o }
    const sum = (o) => ({ n: o.length, max: +Math.max(...o, 0).toFixed(3), median: +([...o].sort((x, y) => x - y)[o.length >> 1] ?? 0).toFixed(3), zero: o.filter((m) => m < 1e-9).length })
    return { drawnFrames: rows.filter((r) => r.d).length, steppedMove: sum(mv('a')), drawnMove: sum(mv('d')), lagMax: +Math.max(...rows.filter((r) => r.d).map((r) => Math.hypot(r.a[0] - r.d[0], r.a[1] - r.d[1])), 0).toFixed(2) }
  }, pick)
  console.log(label, JSON.stringify({ pick, ...res }))
  for (let k = 0; k < 6; k++) { // 6 frames 0.25 s of world time apart
    await page.evaluate((pk) => { const sp = window.__spike; sp.advance(0.25); const a = sp.traffic().ships[pk.i]; sp.aimView(a.x, a.z) }, pick)
    await page.waitForTimeout(700)
    await page.screenshot({ path: shotPath(`screenshots/q819/${label}-f${k}.png`) })
    console.log(label, k, JSON.stringify(await page.evaluate((pk) => window.__spike.fleet().find((f) => f.id === pk.id) ?? null, pick)))
  }
  await ctx.close()
}
console.log('errors', errors)
await browser.close(); await server.close()

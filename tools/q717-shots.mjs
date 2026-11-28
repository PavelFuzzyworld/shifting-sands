// Q717 screenshots: the compass strip (S1 letters + S2 marks): free sailing with a far-behind waypoint (pinned, faded), a pirate / train / village in sight, the race
// running (strip + race line + arrow), and the touch pause menu's Display tab (the new Compass strip row). Desktop 1280x720 and 1920x1080, touch 844x390 and 667x375.
// Writes screenshots/q717/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q717-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q717', { recursive: true })
const server = await createServer({ server: { port: 5717 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const { getWorld } = await server.ssrLoadModule('/src/sim/world.ts')
const villages = getWorld(1).villages.map((v) => ({ x: v.village.cx, z: v.village.cz }))
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(4500)
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q717/${name}.png`) })
const SIZES = [['desktop-1280x720', '', { width: 1280, height: 720 }], ['desktop-1920x1080', '', { width: 1920, height: 1080 }], ['touch-844x390', '&touch', { width: 844, height: 390 }], ['touch-667x375', '&touch', { width: 667, height: 375 }]]
const only = process.argv[2]

// 1. free sailing: every village found, the waypoint far BEHIND the camera (pinned at an edge), a pirate and a train in sight, noon
if (!only || only === 'sail') for (const [name, extra, vp] of SIZES) {
  const page = await open(`seed=1&notitle&nointro${extra}`, vp)
  await page.evaluate(({ v, night }) => {
    const s = window.__spike
    s.exploreAll(6000); s.setTime(night ? 400 : 150)
    const h = 0.6, fx = -Math.sin(h), fz = -Math.cos(h)
    s.teleport(v.x + 70, v.z - 150, h)
    s.setCam(h, 0.3, 28)
    s.setWaypoint(v.x + 70 - fx * 2500, v.z - 150 - fz * 2500) // far behind
    const x = v.x + 70, z = v.z - 150, rx = -fz, rz = fx // right of the heading
    s.placePirate(0, x + fx * 160 + rx * 40, z + fz * 160 + rz * 40, h + 1, 'patrol')
    s.placeTrain(0, x + fx * 230 + rx * -150, z + fz * 230 + rz * -150, h + 1.5)
  }, { v: villages[0], night: !!process.env.NIGHT })
  await page.waitForTimeout(2500)
  console.log(name, JSON.stringify(await page.evaluate(() => ({ pirates: window.__spike.pirates().ships.slice(0, 2).map((p) => [Math.round(p.x), Math.round(p.z), p.state]), sim: (({ x, z }) => ({ x: Math.round(x), z: Math.round(z) }))(window.__spike.sim()) }))))
  await shot(page, `sail${process.env.NIGHT ? '-night' : ''}-${name}`)
  await page.context().close()
}

// 2. a race running: the strip, the race line with its arrow and the gold gate flag
if (!only || only === 'race') for (const [name, extra, vp] of SIZES) {
  const page = await open(`scene=race-run${extra}`, vp)
  await page.evaluate(() => { const s = window.__spike; s.raceSet({ next: 3, t: 60 }); const c = s.race().courses.find((q) => q.vi === 1), a = c.marks[2], b = c.marks[3]; s.teleport(a.x + (b.x - a.x) * 0.4, a.z + (b.z - a.z) * 0.4, Math.atan2(a.x - b.x, a.z - b.z)); s.setCam(0.5, 0.3, 24) })
  await page.waitForTimeout(1800)
  await shot(page, `race-${name}`)
  await page.context().close()
}

// 3. a train in sight (the scene's express beside the runner)
if (!only || only === 'train') for (const [name, extra, vp] of SIZES.slice(0, 1)) {
  const page = await open(`scene=train-runner${extra}`, vp)
  await page.evaluate(() => window.__spike.exploreAll(6000)); await page.waitForTimeout(1500)
  await shot(page, `train-${name}`)
  await page.context().close()
}

// 3b. a pirate in sight (the scene puts one ahead)
if (!only || only === 'train') for (const [name, extra, vp] of [SIZES[0], SIZES[2]]) {
  const page = await open(`scene=pirate-sight${extra}`, vp)
  await page.evaluate(() => window.__spike.exploreAll(6000)); await page.waitForTimeout(2000)
  await shot(page, `pirate-${name}`)
  await page.context().close()
}

// 4. the touch pause menu, Display tab (the Compass strip row)
if (!only || only === 'menu') for (const [name, extra, vp] of [...SIZES.slice(2), ['touch-800x330', '&touch', { width: 800, height: 330 }], SIZES[0]]) {
  const page = await open(`seed=1&notitle&nointro${extra}`, vp)
  await page.evaluate(() => { const s = window.__spike; s.setPaused(true); s.setTab(4) })
  await page.waitForTimeout(1200)
  await shot(page, `menu-display-${name}`)
  await page.context().close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

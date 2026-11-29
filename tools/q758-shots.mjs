// Q758 screenshots + checks: a ship that goes into a rift's lip fast is swallowed (1 hull damage, a card, a wake at the nearest village).
// ?scene=rift&auto drives straight at the lip (scene `rift`, fast); shots: approach, fall start, mid-fall, the card on black, the wake beat, docked with the hull -1, and a slow touch that still bounces.
// Run: CHROME_PATH=<headless chrome> node tools/q758-shots.mjs   (prints "q758 ok" when every check passed; ONLY=1 / ONLY=2 runs one part: the software renderer is slow, the whole run takes minutes)
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = [], fails = []
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what) }

async function open(query) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('navigated:', f.url()) })
  await page.goto(base + query)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.evaluate(() => window.__spike.setControls(false))
  return page
}
const snap = (page, name) => page.screenshot({ path: shotPath(`screenshots/q758/${name}.png`) })
const state = async (page) => { for (let k = 0; ; k++) { try { return await page.evaluate(() => window.__spike.riftFall()) } catch (e) { if (k > 5) throw e; await page.waitForFunction(() => window.__spike, null, { timeout: 60000 }).catch(() => {}); await page.waitForTimeout(500) } } } // (the dev server may reload the page once)
async function until(page, pred, what, ms = 90000) {
  const t0 = Date.now()
  for (;;) {
    const s = await state(page)
    if (pred(s)) return s
    if (Date.now() - t0 > ms) { check(false, `timed out waiting for ${what}: ${JSON.stringify(s)}`); return s }
    await page.waitForTimeout(40)
  }
}

// 1. a fast ship drives into the lip
if (!process.env.ONLY || process.env.ONLY === '1') {
  const page = await open('?scene=rift&auto')
  const s0 = await state(page)
  console.log('start', JSON.stringify(s0))
  await snap(page, '1-approach')
  const hull0 = await page.evaluate(() => window.__spike.setHull(5))
  const fallS = await until(page, (s) => s.fall !== null, 'the fall to start')
  await snap(page, '2-fall-start')
  const near = fallS.villages.filter((v) => v.docks > 0).sort((a, b) => Math.hypot(a.x - fallS.x, a.z - fallS.z) - Math.hypot(b.x - fallS.x, b.z - fallS.z))[0]
  const mid = await until(page, (s) => s.fall && s.fall.t >= 0.6, 'mid-fall')
  await snap(page, '3-mid-fall')
  const card = await until(page, (s) => s.scene && !s.scene.woke && s.scene.black >= 0.99 && s.scene.i === 0 && s.scene.text, 'the card on black')
  await page.waitForTimeout(700)
  await snap(page, '4-card-on-black')
  check(card.scene?.text?.length > 0 && card.scene.sub?.length > 0, `the card says "${card.scene?.text}" / "${card.scene?.sub}"`)
  const wake = await until(page, (s) => s.scene?.woke && s.scene.black < 0.4, 'the wake beat')
  await snap(page, '5-wake-beat')
  check(wake.hull === 4, `hull 5 -> ${wake.hull}`)
  check(wake.scene?.text?.startsWith('You wake in '), `wake line "${wake.scene?.text}" / "${wake.scene?.sub}"`)
  const done = await until(page, (s) => s.scene === null && s.fall === null, 'the scene to end')
  await page.waitForTimeout(800)
  await snap(page, '6-docked-hull-1')
  console.log('end', JSON.stringify(done))
  check(done.hull === 4, 'hull stays at 4 after the scene')
  check(done.dockVi === near.vi, `woke at the nearest village with a dock (${near.vi}; docked at ${done.dockVi})`)
  check(done.dock === 'docked' || done.dock === 'docking', `docked at a village (dock phase ${done.dock}, village ${done.dockVi})`)
  await page.context().close()
}

// 2. a slow touch (under swallowSpeed) still bounces: no fall, no scene, the ship stays outside the rift
if (!process.env.ONLY || process.env.ONLY === '2') {
  const page = await open('?scene=rift')
  const r = (await page.evaluate(() => window.__spike.rifts()))[0], s0 = await state(page)
  const dx = r.x - s0.x, dz = r.z - s0.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d
  await page.evaluate(({ x, z, h }) => { window.__spike.teleport(x, z, h); window.__spike.setSpeed(4.9) }, { x: r.x - ux * (r.hw + 4.5), z: r.z - uz * (r.hw + 4.5), h: Math.atan2(-ux, -uz) })
  let minD = 1e9, fell = false, maxSpeedAfter = 0
  for (let k = 0; k < 60; k++) { const s = await state(page); minD = Math.min(minD, Math.hypot(s.x - r.x, s.z - r.z)); fell ||= !!s.fall || !!s.scene; await page.waitForTimeout(40) }
  await snap(page, '7-slow-touch-bounce')
  check(!fell, 'a slow touch (4.9 m/s) does not swallow the ship')
  check(minD > r.hw * 0.9, `it stayed outside the rift (closest ${minD.toFixed(1)} m of half-width ${r.hw.toFixed(1)})`)
  void maxSpeedAfter
  await page.context().close()
}

console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
check(errors.length === 0, 'no page errors')
await browser.close()
await server.close()
console.log(fails.length ? `q758 FAILED: ${fails.join('; ')}` : 'q758 ok')
process.exit(fails.length ? 1 : 0)

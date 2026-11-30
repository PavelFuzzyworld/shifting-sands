// Q794 S3 screenshots (Pavel 2026-11-29: after the pirate base is destroyed "south-west region is the only one with a small and a large pirate ship, everywhere else is perfectly safe"):
// the scenes 'after-base' (the small ship) and 'after-base-large' (the large one) inside the south-west region; then the natural path in the real game: the dev toggle (`__spike.setBaseDestroyed`, same as L1 + R1) with the
// player far away, every band leaves out of view, only the pair remains, a trade route that used to have a band is empty, the pair survives a reload (the pair in its region: the scenes).
// Writes screenshots/q794/<date>-*.png (shotPath). Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q794-shots.mjs     (ONLY=scenes | natural: one part)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q794', { recursive: true })
const server = await createServer({ server: { port: 5794 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport = { width: 1280, height: 720 }) => {
  const ctx = await browser.newContext({ viewport })
  // (a fresh world per context, once: a story key is seeded, since with ?nointro and none the story flags are never written; the pirates do not hunt (piratePeace) so the shots are calm)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q794')) { localStorage.clear(); sessionStorage.setItem('q794', '1'); localStorage.setItem('shifting-sands:story:v1:seed1', '{"v":1,"intro":true}') } localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q794/${name}.png`) })
const ships = (page) => page.evaluate(() => window.__spike.pirates().ships.map((p) => ({ id: p.id, hull: p.hull, state: p.state, route: p.route, x: Math.round(p.x), z: Math.round(p.z) })))
const out = {}

if (process.env.ONLY !== 'natural') {
  for (const name of ['after-base', 'after-base-large']) {
    const page = await open(`?scene=${name}&notitle&nointro`)
    await page.waitForTimeout(6000)
    out[name] = await ships(page)
    await shot(page, name)
    await page.context().close()
  }
}

if (process.env.ONLY !== 'scenes') {
  let page = await open('?nointro&seed=1&vessel=shipLarge&notitle')
  await page.waitForTimeout(4000)
  out.before = await ships(page)
  const bands = out.before.filter((p) => p.id < 1000 && p.state !== 'beaten')
  // a point far from every pirate (the bands must be able to leave out of view)
  const far = await page.evaluate((list) => { for (const [x, z] of [[700, 700], [-700, 700], [700, -700], [-700, -700], [0, 700], [0, -700]]) if (list.every((p) => Math.hypot(p.x - x, p.z - z) > 500)) return [x, z]; return [700, 700] }, out.before)
  await page.evaluate(([x, z]) => { window.__spike.teleport(x, z, 0, false); window.__spike.setBaseDestroyed(true) }, far)
  out.far = far
  await page.waitForTimeout(25000) // (the sight rule has had its look: every band is unseen and far, so it has left)
  out.afterBase = await ships(page)
  out.story = await page.evaluate(() => window.__spike.story())
  // a trade route that used to have a band: the player at the place the band patrolled
  const b = bands[0]
  if (b) {
    await page.evaluate((p) => { window.__spike.teleport(p.x, p.z, Math.PI, false); window.__spike.view(0, 0.3, 40) }, b)
    await page.waitForTimeout(5000)
    out.emptyRoute = { at: [b.x, b.z], pos: await page.evaluate(() => window.__spike.shipPos()), ships: await ships(page) }
    await shot(page, 'empty-route')
  }
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.reload()
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  await page.waitForTimeout(6000)
  out.afterReload = await ships(page)
  await page.context().close()
}
console.log(JSON.stringify(out, null, 1))
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

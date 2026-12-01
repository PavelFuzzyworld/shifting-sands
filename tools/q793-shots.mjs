// Q793 S4 + S5 screenshots (Pavel 2026-11-29: traffic reflects the docks built and the story stage): home at the START (degraded: about 3-4 skiffs, the liners at anchor, the runners idle),
// home PERFECT (every dock: the busy look, 12 skiffs and 3 traders a route, the liners and runners working) and home AFTER THE BASE (busy: 12 skiffs, 3 traders a route; the docks stay as the player left them).
// Prints the counts it measured (skiffs, traders, liner states, runner phases). Writes screenshots/q793/<date>-*.png (shotPath).
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q793-shots.mjs     (ONLY=start | perfect | base: one part)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q793', { recursive: true })
const server = await createServer({ server: { port: 5793 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const { getWorld } = await server.ssrLoadModule('/src/sim/world.ts')
const home = getWorld(1).villages[0].village
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query = '?nointro&seed=1&vessel=shipLarge&notitle') => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q793')) { localStorage.clear(); sessionStorage.setItem('q793', '1'); localStorage.setItem('shifting-sands:story:v1:seed1', '{"v":1,"intro":true}') } localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  await page.waitForTimeout(3000)
  return page
}
const measure = (page) => page.evaluate(() => {
  const t = window.__spike.traffic(), tr = window.__spike.trains()
  const ph = {}; for (const s of t.states) ph[s.behaviour] = (ph[s.behaviour] ?? 0) + 1
  return { skiffs: t.skiffs.length, ships: t.states.length, behaviours: ph, runners: tr?.runners.map((r) => `${r.vi}:${r.ph}`) }
})
const out = {}
const atHome = async (page, off = 150) => { // the player off the home harbour, looking down on it
  await page.evaluate(([x, z, h]) => { window.__spike.teleport(x, z, h, true); window.__spike.view(0, 0.5, 90) }, [home.cx + home.harbor[0] * off, home.cz + home.harbor[1] * off, Math.atan2(-home.harbor[0] * -1, -home.harbor[1] * -1)])
}
const run = async (name, setup) => {
  const page = await open()
  await setup(page)
  await atHome(page)
  await page.evaluate(() => window.__spike.advance(120)) // two simulated minutes: the skiffs fill, the liners' first wait is over
  await page.waitForTimeout(2500)
  out[name] = await measure(page)
  await page.screenshot({ path: shotPath(`screenshots/q793/${name}.png`) })
  await page.context().close()
}
if (!process.env.ONLY || process.env.ONLY === 'start') await run('home-start', async () => {})
if (!process.env.ONLY || process.env.ONLY === 'perfect') await run('home-perfect', (page) => page.evaluate(() => window.__spike.perfectDocks()))
if (!process.env.ONLY || process.env.ONLY === 'base') await run('home-after-base', (page) => page.evaluate(() => window.__spike.setBaseDestroyed(true)))
console.log(JSON.stringify(out, null, 1))
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

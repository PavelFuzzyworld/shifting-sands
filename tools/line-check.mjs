// Q365 check: find a dock in use, sail up to it, hold Interact to get in line, watch the time-lapse until the ship docks. Writes screenshots/line-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/line-check.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
mkdirSync('screenshots', { recursive: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
await page.goto(`${base}?${process.env.LINE_QUERY ?? 'scene=fleet-harbor'}`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.evaluate(() => window.__spike.exploreAll(20000))
let spot
for (let i = 0; i < 40 && !spot; i++) {
  spot = await page.evaluate(() => window.__spike.dockSpots().find((d) => d.taken && d.x !== undefined))
  if (!spot) await page.evaluate(() => window.__spike.advance(5))
}
if (!spot) { console.log('no dock in use found', JSON.stringify(await page.evaluate(() => ({ spots: window.__spike.dockSpots().length, beh: window.__spike.traffic().states.map((s) => s.behaviour).join(',') })))); process.exit(1) }
console.log('spot', JSON.stringify(spot))
await page.evaluate((s) => window.__spike.teleport(s.x, s.z, s.heading), spot)
await page.waitForTimeout(1500)
console.log('offer', JSON.stringify(await page.evaluate(() => window.__spike.dock().offer)))
await page.screenshot({ path: shotPath('screenshots/line-1-offer.png') })
await page.keyboard.down('KeyE')
await page.waitForTimeout(1200)
await page.screenshot({ path: shotPath('screenshots/line-2-hold.png') })
await page.waitForFunction(() => window.__spike.dock().phase !== 'holding', null, { timeout: 30000 }).catch(() => {}) // (headless frames are slow: the 2 s hold takes longer)
await page.keyboard.up('KeyE')
const t0 = Date.now()
let shot = false, phase = ''
while (Date.now() - t0 < 180000) {
  const d = await page.evaluate(() => ({ phase: window.__spike.dock().phase, tod: window.__spike.time().tod }))
  if (d.phase !== phase) { console.log(((Date.now() - t0) / 1000).toFixed(1), 's', d.phase, 'tod', d.tod.toFixed(0)); phase = d.phase }
  if (d.phase === 'waiting' && !shot && Date.now() - t0 > 3000) { await page.screenshot({ path: shotPath('screenshots/line-3-waiting.png') }); shot = true }
  if (d.phase === 'waiting' && process.env.LINE_SKIP && shot) await page.evaluate(() => window.__spike.skipDock()) // LINE_SKIP=1: Skip while in line (the world then runs as fast as the frame allows)
  if (d.phase === 'docked' || d.phase === 'prompt' || d.phase === 'idle') break
  await page.waitForTimeout(250)
}
await page.waitForTimeout(800)
await page.screenshot({ path: shotPath('screenshots/line-4-end.png') })
if (phase === 'docked') { // the leaving scene: only its last TUNING.cine.last seconds
  await page.evaluate(() => window.__spike.undockNow())
  const u0 = Date.now(), g0 = await page.evaluate(() => window.__spike.time().t)
  await page.waitForFunction(() => window.__spike.dock().phase !== 'undocking', null, { timeout: 60000 }).catch(() => {})
  console.log('undock', ((Date.now() - u0) / 1000).toFixed(1), 's real,', (await page.evaluate(() => window.__spike.time().t) - g0).toFixed(1), 's game, phase', await page.evaluate(() => window.__spike.dock().phase))
}
console.log('end', phase, errors.length ? `ERRORS: ${errors.join('; ')}` : 'no page errors')
await browser.close(); await server.close()

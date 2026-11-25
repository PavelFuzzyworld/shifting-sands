// Q715 slice 1 (Edith): world 1's statue in her sand bowl at three sand times: buried (half a swell period from her low point), a head peek (one dune
// pass before it) and her window (the low point: 80 % of her out). The camera orbits a point at her middle; the ship waits 45 m off. Prints her place,
// how much shows and the ground under her: screenshots/<date>-q715-edith-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q715-edith-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5214 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?seed=1&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
const e = await page.evaluate(() => window.__spike.edith())
out.site = { x: e.x, z: e.z, top: +e.top.toFixed(2), base: +e.base.toFixed(2), first: Math.round(e.first), period: Math.round(e.period) }
await page.evaluate(({ x, z }) => { window.__spike.setTime(150); window.__spike.teleport(x + 45, z + 10, 1.4) }, e)
await page.waitForTimeout(3000)
const P = e.period, peak = e.first + P, dune = P / 3
for (const [label, t] of [['0-buried', peak - P / 2], ['1-peek', peak - dune], ['2-window', peak]]) {
  await page.evaluate((t) => window.__spike.setSand(t), t)
  await page.evaluate(({ x, z, base }) => window.__spike.focus(x, base + 4, z), e)
  await page.waitForTimeout(2500)
  const now = await page.evaluate(() => window.__spike.edith())
  out[label] = { t: Math.round(t), shown: +now.shown.toFixed(2), ground: +now.ground.toFixed(2) }
  await page.screenshot({ path: shotPath(`screenshots/q715-edith-${label}.png`) })
}
console.log(JSON.stringify(out), errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

// The spyglass's camera flight (Pavel 2026-11-25): frames while it opens (the camera flies up to the masthead) and while it closes
// (back down to the orbit camera), on the sailboat in world 1: screenshots/<date>-glass-fly-{in,out}-<n>.png with the flight's progress.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/glass-fly-shots.mjs [night]
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5211 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], log = []
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?seed=1&notitle&nointro&vessel=sailboat`)
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
const night = process.argv.includes('night') // (`night`: at night, to see the masthead lantern go out first and come back last)
await page.evaluate((n) => window.__spike.setTime(n ? 400 : 150), night)
await page.waitForTimeout(4000)
for (const dir of ['in', 'out']) {
  await page.evaluate((d) => (d === 'in' ? window.__spike.openGlassNow() : window.__spike.closeGlassNow()), dir)
  for (let n = 0; n < 8; n++) {
    const f = await page.evaluate(() => window.__spike.glassFlyNow())
    const fv = await page.evaluate(() => window.__spike.fovNow())
    log.push(`${dir} ${n}: ${f ? `${f.dir} k ${f.k.toFixed(2)} boat ${f.hidden ? 'hidden' : 'shown'}` : 'done'}  fov ${fv.shown?.toFixed(1)} (target ${fv.target?.toFixed(1)})`)
    await page.screenshot({ path: shotPath(`screenshots/glass-fly-${night ? 'night-' : ''}${dir}-${n}.png`) })
    if (!f) break
  }
  await page.waitForTimeout(1500)
}
console.log(log.join('\n'))
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

// Q630 (Pavel 2026-11-23: "at night, the view from the tug is just of a torch in the middle of the view. please move the torch or the camera"):
// ?scene=train-ride at midnight, the TUG view, one screenshot per eye (env TUG_EYES, TUG_TOD): screenshots/<date>-q630-view<view>-<tod>-<u>-<up>.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q630-tug-night.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

// TUG_VIEW = the look view (0 boat, 1 tug (default), 2 trackside); TUG_EYES = "u:up,u:up" (share of the tug's length ahead of its middle : m up); TUG_TOD = seconds into the day (default 426 = midnight)
const eyes = (process.env.TUG_EYES ?? '0.3:3.8,0.3:5.5,0.3:6.5').split(',').map((p) => p.split(':').map(Number))
const tod = Number(process.env.TUG_TOD ?? 426)
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => [] })
await page.goto(`${base}?scene=train-ride&vessel=sailboat&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.evaluate(() => window.__spike.advance(2))
await page.waitForTimeout(2000)
const started = await page.evaluate((VIEW) => { const s = window.__spike; const ok = s.lookNow(Number(VIEW)); return ok }, process.env.TUG_VIEW ?? '1')
for (const [u, up] of eyes) {
  await page.evaluate(([u, up, tod]) => { const s = window.__spike; s.lookTune({ u, up }); s.setTime(tod) /* midnight 426: (nightStart 373 + length 480) / 2 */ }, [u, up, tod])
  await page.waitForTimeout(4000)
  await page.screenshot({ path: shotPath(`screenshots/q630-view${process.env.TUG_VIEW ?? '1'}-${tod}-${u}-${up}.png`) })
}
console.log(JSON.stringify({ started, state: await page.evaluate(() => window.__spike.lookState().view), errors }))
await browser.close(); await server.close()

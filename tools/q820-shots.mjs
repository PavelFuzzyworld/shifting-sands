// Q820 screenshots: the ending's flight over the mesa / giant rocks it now clears (scene 'base-ending-credits' = the tour phase), at the tour fractions where the lifted path differs most from the sand-only one.
// Writes screenshots/q820/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q820-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q820', { recursive: true })
const server = await createServer({ server: { port: 5820 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`${base}?scene=base-ending-credits&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
await page.waitForFunction(() => window.__spike.endingPhase().phase === 'tour', null, { timeout: 120000 })
for (const u of [0.34, 0.38, 0.42, 0.46]) {
  await page.evaluate((u) => window.__spike.endingSeek(u), u)
  await page.waitForTimeout(9000)
  console.log(u, JSON.stringify(await page.evaluate(() => window.__spike.endingPhase())))
  await page.screenshot({ path: shotPath(`screenshots/q820/ending-flight-over-mesa-u${Math.round(u * 100)}.png`) })
}
await browser.close(); await server.close()

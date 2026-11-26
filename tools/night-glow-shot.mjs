// Night look at the hulls' glow (Pavel 2026-11-25: "at night, some boats glow yellow, as if they are fluorescent"): ?scene=train-ride at midnight (tod 426), the usual camera behind the boat, beside the train's yellow tug.
// Writes screenshots/<date>-night-glow-<NAME>.png (env NAME, default 'now'). Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/night-glow-shot.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5221 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => [] })
await page.goto(`${base}?scene=train-ride&vessel=sailboat&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
await page.evaluate(() => window.__spike.advance(2))
await page.waitForTimeout(2000)
await page.evaluate(() => window.__spike.setTime(426))
await page.waitForTimeout(4000)
await page.screenshot({ path: shotPath(`screenshots/night-glow-${process.env.NAME ?? 'now'}.png`) })
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

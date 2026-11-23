// Q630 (Pavel 2026-11-23: "the following cameras are very jittery ... keep the camera steady and move it slowly"): ?scene=train-ride, the
// TRACKSIDE view, a frame every PAN_GAP wall seconds (default 6; headless runs ~0.3 s of game per wall second) for PAN_N frames (default 6), and
// the camera's yaw each time: screenshots/<date>-q630-pan-<i>.png. Run: CHROME_PATH=<chrome-headless-shell> node tools/q630-pan.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const gap = Number(process.env.PAN_GAP ?? 6), n = Number(process.env.PAN_N ?? 6)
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
const started = await page.evaluate(() => window.__spike.lookNow(2))
for (let i = 0; i < n; i++) {
  await page.waitForTimeout(gap * 1000)
  const l = await page.evaluate(() => window.__spike.lookState())
  await page.screenshot({ path: shotPath(`screenshots/q630-pan-${i}.png`) })
  console.log(i, JSON.stringify({ yaw: l.eye && +l.eye.yaw.toFixed(3), eye: l.eye && [Math.round(l.eye.x), Math.round(l.eye.z)] }))
}
console.log(JSON.stringify({ started, errors }))
await browser.close(); await server.close()

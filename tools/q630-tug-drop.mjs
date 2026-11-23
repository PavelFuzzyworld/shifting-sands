// Q630 (Pavel 2026-11-23: "the camera doesn't follow the lead tug", drops 2026-11-23-091412 / -091426): restore a drop (env DROP, default
// 2026-11-23-091412; it rides the express at night), then in each look view print the eye and every train's head position, and
// screenshot it: screenshots/<date>-q630-drop-<view>.png. Run: CHROME_PATH=<chrome-headless-shell> node tools/q630-tug-drop.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const stem = process.env.DROP ?? '2026-11-23-091412'
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => [] })
await page.goto(`${base}?restore=${stem}`)
await page.waitForURL((u) => !u.search.includes('restore'), { timeout: 60000 })
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
await page.waitForTimeout(6000)
for (const [vi, name] of [[0, 'boat'], [1, 'tug'], [2, 'trackside']]) {
  const ok = await page.evaluate((v) => window.__spike.lookNow(v), vi)
  await page.waitForTimeout(3000)
  const info = await page.evaluate(() => { const s = window.__spike, l = s.lookState(), t = s.trains(); return { view: l.view, on: l.on, eye: l.eye, trains: t?.trains } })
  console.log(name, ok, JSON.stringify(info))
  await page.screenshot({ path: shotPath(`screenshots/q630-drop-${name}.png`) })
}
console.log(JSON.stringify({ url: page.url(), errors }))
await browser.close(); await server.close()

// Q831 screenshots: a storm wall crossing uneven ground, frames SPACING ms apart plus a trace of the first puff's height.
// Writes screenshots/q831/<date>-<LABEL>-N.png. Run: LABEL=after CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q831-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const label = process.env.LABEL ?? 'after', spacing = Number(process.env.SPACING ?? 1500)
mkdirSync('screenshots/q831', { recursive: true })
const server = await createServer({ server: { port: 5231 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro&notitle`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(() => { window.__spike.setTime(150); window.__spike.teleport(-250, 176, Math.PI, false) })
await page.waitForTimeout(3000)
await page.keyboard.press('Backspace')
await page.waitForTimeout(3000)
console.log('spawn', await page.evaluate(() => window.__spike.spawnStorm('coming', 'haboob')))
await page.waitForTimeout(2000)
const trace = []
for (let n = 1; n <= 6; n++) {
  await page.waitForTimeout(spacing)
  const s = await page.evaluate(() => window.__spike.storms())
  trace.push(s.puff0 ? +s.puff0.y.toFixed(2) : null)
  await page.screenshot({ path: shotPath(`screenshots/q831/${label}-${n}.png`) })
}
console.log(label, 'puff0.y', JSON.stringify(trace))
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

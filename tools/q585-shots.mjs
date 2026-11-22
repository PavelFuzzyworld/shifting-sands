// Q585 screenshots: an action shown (the volley followed by the camera: a short series from the shot to the impact, then the result in the letterbox). Writes screenshots/q585/*.png. Run: CHROME_PATH=<chrome-headless-shell> node tools/q585-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q585', { recursive: true })
const server = await createServer({ server: { port: 5585 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(`${base}?scene=battle&seed=1`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(4800)
await page.keyboard.down('Enter')
await page.waitForFunction(() => !!window.__spike.fight()?.show, null, { timeout: 120000 })
await page.keyboard.up('Enter')
// a series while the ball flies (the headless game runs at a few frames a second: every frame counts)
for (let i = 0; i < 8; i++) {
  const s = await page.evaluate(() => window.__spike.fight()?.show)
  console.log(i, JSON.stringify(s))
  await page.screenshot({ path: shotPath(`screenshots/q585/ball-${i}.png`) })
  if (!s || s.phase !== 'act') break
}
await page.waitForFunction(() => window.__spike.fight()?.show?.phase === 'result', null, { timeout: 60000 }); await page.waitForTimeout(900)
await page.screenshot({ path: shotPath('screenshots/q585/result.png') })
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

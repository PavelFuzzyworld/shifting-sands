// Q768 screenshots: the south-west storm lifting once both lighthouses are lit. Free sailing, seed 1, the ship 70 m off the pirate line; the fallen lighthouse is rebuilt and the
// whole one lit through the dev hooks, then the lift scene's frames (by its own clock), the view after it, and the storms probe (region gone).
// Writes screenshots/q768/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q768-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q768', { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro&notitle`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(4000)
await page.evaluate(() => { window.__spike.setTime(150); window.__spike.teleport(-250, 176, Math.PI, false) }) // (by day; the line runs along z = 246 here: the ship faces it from 70 m)
await page.waitForTimeout(3000)
await page.keyboard.press('Backspace') // (a first sight of a nearby village may play its tour)
await page.waitForTimeout(4000)
await page.screenshot({ path: shotPath('screenshots/q768/before.png') })
console.log('before', JSON.stringify(await page.evaluate(() => { const s = window.__spike.storms(); return { region: s.region, puffs: s.puffs } })))
console.log('lit', JSON.stringify(await page.evaluate(() => { window.__spike.setLighthouseRepaired(true); return window.__spike.setNightWatchLit(true) })))
const marks = [1.2, 2.8, 4.2, 5.6]
let k = 0
for (let i = 0; i < 2000 && k < marks.length; i++) {
  const s = await page.evaluate(() => window.__spike.sight())
  if (s && s.kind === 'storm' && s.t >= marks[k]) { await page.screenshot({ path: shotPath(`screenshots/q768/lift-${k + 1}.png`) }); console.log('shot', k + 1, JSON.stringify(s)); k++ }
  else if (!s && k > 0) break
  await page.waitForTimeout(50)
}
for (let i = 0; i < 60 && await page.evaluate(() => !!window.__spike.sight()); i++) { if (i % 10 === 0) console.log('waiting', JSON.stringify(await page.evaluate(() => [window.__spike.sight(), window.__spike.storms().region]))); await page.waitForTimeout(2000) }
await page.waitForTimeout(3000)
await page.screenshot({ path: shotPath('screenshots/q768/after.png') })
console.log('after', JSON.stringify(await page.evaluate(() => { const s = window.__spike.storms(); return { region: s.region, puffs: s.puffs } })))
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

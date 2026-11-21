// Q563 screenshots: the white fog that fills the rifts: ?scene=rift by day from the default camera, from above, along the canyon, and at night.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?scene=rift`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.evaluate(() => window.__spike.setControls(false))
await page.waitForTimeout(4000)
const shot = async (name) => { await page.waitForTimeout(2500); await page.screenshot({ path: shotPath(`screenshots/q563/${name}.png`) }) }
const r = (await page.evaluate(() => window.__spike.rifts()))[0]
console.log('rift', JSON.stringify(r))
await shot('1-day-default')
await page.evaluate((a) => { window.__spike.focus(a.x, 0, a.z); window.__spike.view(0.3, 1.2, 110) }, r)
await shot('2-day-above')
await page.evaluate((a) => { window.__spike.focus(a.x, 0, a.z); window.__spike.view(1.2, 0.35, 130) }, r)
await shot('3-day-along')
await page.evaluate((a) => { window.__spike.focus(a.x, 0, a.z); window.__spike.view(0.3, 0.12, 70) }, r)
await shot('4-day-low-side')
await page.evaluate(() => window.__spike.setTime(0))
await page.evaluate((a) => { window.__spike.focus(a.x, 0, a.z); window.__spike.view(0.3, 1.0, 110) }, r)
await shot('5-night-above')
await page.evaluate(() => window.__spike.focus())
await shot('6-night-default')
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

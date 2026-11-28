// Q743 screenshots: the desktop controls list (the ` key) at two window sizes -> screenshots/<date>-q743-controls-<w>x<h>.png.
// Run: CHROME_PATH=<headless chrome> nice -n 15 node tools/q743-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5743 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [w, h] of [[1280, 720], [1440, 1090]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.on('pageerror', (e) => errors.push(`${w}x${h}: ${e.message}`))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  await page.goto(`${base}?scene=storm-after&nointro`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(3000)
  await page.keyboard.press('Backquote'); await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath(`screenshots/q743-controls-${w}x${h}.png`) })
  await page.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

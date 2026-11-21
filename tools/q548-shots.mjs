// Q548 screenshots: the Logbook (renamed from the ship's book; its News tab is now Log): the touch button and the open book on a phone, the desktop book.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5200 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [name, opts] of [['phone', { viewport: { width: 800, height: 330 }, hasTouch: true, isMobile: true }], ['desktop', { viewport: { width: 1280, height: 720 } }]]) {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(base)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(5000)
  await page.screenshot({ path: shotPath(`screenshots/q548/${name}-1-play.png`) })
  await page.keyboard.press('q'); await page.waitForTimeout(800)
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath(`screenshots/q548/${name}-2-log-tab.png`) })
  await ctx.close()
}
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

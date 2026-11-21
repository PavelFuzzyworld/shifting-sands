// Q561 screenshots: the pause menu's Sound tab with the All sound and Music on check boxes (desktop: P then E; phone: the Pause button, then the Sound tab).
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5202 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 800, height: 330 }, hasTouch: true, isMobile: true }]]) {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`))
  await page.goto(base)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(5000)
  if (name === 'desktop') { await page.keyboard.press('p'); await page.waitForTimeout(500); await page.keyboard.press('e') }
  else { await page.touchscreen.tap(38, 38); await page.waitForTimeout(800); await page.evaluate(() => window.__spike.setTab(1)) }
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath(`screenshots/q561/${name}-sound-tab.png`) })
  await ctx.close()
}
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

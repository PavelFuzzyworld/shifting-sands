// Q545 screenshots: the first-sail tips (scene first-sail-tips) on the keyboard, a PlayStation pad, an Xbox pad and a phone; every line is skipped through to the reply.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5201 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?scene=first-sail-tips`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const runs = [['keys', '', { viewport: { width: 1280, height: 720 } }], ['ps', '&pad=playstation', { viewport: { width: 1280, height: 720 } }], ['xbox', '&pad=xbox', { viewport: { width: 1280, height: 720 } }], ['phone', '', { viewport: { width: 800, height: 330 }, hasTouch: true, isMobile: true }]]
for (const [name, q, opts] of runs) {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`))
  await page.goto(base + q)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(4000)
  if (name === 'phone') await page.touchscreen.tap(400, 100)
  // lines 2-4 name the buttons: show each one fully
  for (let line = 0; line < 4; line++) {
    for (let i = 0; i < 40; i++) { const t = await page.evaluate(() => window.__spike.talk()); if (!t || t.line > line) break; if (t.line === line && t.phase !== 'typing') break; await page.waitForTimeout(150) }
    const t = await page.evaluate(() => window.__spike.talk())
    if (t && t.line >= 1) await page.screenshot({ path: shotPath(`screenshots/q545/${name}-line${t.line + 1}.png`) })
    if (name === 'phone') await page.touchscreen.tap(400, 100); else await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
  }
  console.log(name, JSON.stringify(await page.evaluate(() => window.__spike.talk())))
  await ctx.close()
}
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

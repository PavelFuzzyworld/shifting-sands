// Repairs cost coins (Pavel 2026-11-20): the Harbour master's Repair row with too few coins (greyed, the reason), with 12 coins (still short of the pack of 15: greyed, Q692), with enough, then after paying (+3); plus the touch layout.
// Writes screenshots/repair/*.png. Run: CHROME_PATH=<chrome-headless-shell> node tools/repair-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/repair', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [label, viewport, touch] of [['desktop', { width: 1280, height: 720 }, false], ['touch-800x330', { width: 800, height: 330 }, true]]) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?scene=village-harbour`)
  await page.waitForFunction(() => window.__spike && window.__spike.dockRow, null, { timeout: 60000 })
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__spike.dockRow('harbour'))
  await page.waitForTimeout(800)
  const shot = (n) => page.screenshot({ path: shotPath(`screenshots/repair/${label}-${n}.png`) })
  await shot('1-no-coins')
  await page.evaluate(() => window.__spike.earn('find', 12))
  await page.waitForTimeout(600)
  await shot('2-short') // (Q692: no part repair)
  await page.evaluate(() => window.__spike.earn('find', 100))
  await page.waitForTimeout(600)
  await shot('3-all')
  await page.evaluate(() => window.__spike.dockRow('repair'))
  await page.waitForTimeout(600)
  await shot('4-paid')
  console.log(label, JSON.stringify(await page.evaluate(() => ({ coins: window.__spike.purse().coins, ledger: window.__spike.purse().ledger.slice(-1) }))))
  await ctx.close()
}
console.log('errors', errors)
await browser.close(); await server.close()

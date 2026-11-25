// Q703 (touch GLASS while riding a train, boat view) and Q704 (the desktop Logbook's close button): screenshots/<date>-q703-*.png, -q704-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q703-q704-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5207 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}

// Q703: a phone, riding a train, looking from the boat: GLASS bottom right; a tap opens the spyglass (its Back in the same place).
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  await ctx.addInitScript(() => { navigator.getGamepads = () => [] })
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}?scene=train-ride&vessel=sailboat&nointro`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.evaluate(() => window.__spike.advance(2)); await page.waitForTimeout(2000)
  out.look = await page.evaluate(() => window.__spike.lookNow(0)); await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/q703-look-boat.png') })
  // the GLASS button = the spyglass's Back rect: the lever column's bottom right (CSS px from the touch layout)
  const r = await page.evaluate(async () => { const { touchLayout } = await import('/src/input/touch.ts'); const c = document.querySelector('canvas'); const k = c.width / c.clientWidth; const l = touchLayout(c.width, c.height, { top: 0, right: 0, bottom: 0, left: 0 }, k); const g = l.glassBack; return { x: (g.x + g.w / 2) / k, y: (g.y + g.h / 2) / k } })
  await page.touchscreen.tap(r.x, r.y); await page.waitForTimeout(1500)
  out.glassAfterTap = await page.evaluate(() => window.__spike.glass().on)
  await page.screenshot({ path: shotPath('screenshots/q703-glass-open.png') })
  await page.touchscreen.tap(r.x, r.y); await page.waitForTimeout(1000)
  out.glassAfterBack = await page.evaluate(() => window.__spike.glass().on)
  await ctx.close()
}
// Q704: desktop, the Logbook open: the close square top right; hovered; a click closes the book.
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => [] })
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}?scene=almanac&nointro`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(4000)
  out.bookOpen = await page.evaluate(() => window.__spike.quests().open)
  await page.mouse.move(100, 600); await page.waitForTimeout(500)
  await page.screenshot({ path: shotPath('screenshots/q704-book-close.png') })
  const r = await page.evaluate(async () => { const { villageMenuLayout } = await import('/src/sim/villageMenu.ts'); const c = document.querySelector('canvas'); const k = c.width / c.clientWidth; const lay = villageMenuLayout(c.width, c.height, window.__spike.quests().limit ?? 6, false, 1, false, undefined, true); const b = lay.close; return { x: (b.x + b.w / 2) / k, y: (b.y + b.h / 2) / k } })
  await page.mouse.move(r.x, r.y); await page.waitForTimeout(500)
  await page.screenshot({ path: shotPath('screenshots/q704-book-close-hover.png') })
  await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(800)
  out.bookAfterClick = await page.evaluate(() => window.__spike.quests().open)
  await ctx.close()
}
console.log(JSON.stringify({ ...out, errors }))
await browser.close(); await server.close()

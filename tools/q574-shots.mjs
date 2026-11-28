// Q574 screenshots: the pause menu's About tab with the What's new row (the About text at several scroll positions (Q646), desktop and touch, incl. the 3-column 667x300 phone), and the developer
// diary pages served by the dev server (the index and the newest release page, desktop and phone width).
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q574-shots.mjs   (writes screenshots/q574/*.png)
import { mkdirSync, readdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q574', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ABOUT = 5, PAGES = 5 // (Q735: the Music tab moved About to 5)

for (const [name, vp, touch] of [['desk', { width: 1280, height: 720 }, false], ['touch800', { width: 800, height: 330 }, true], ['touch667x300', { width: 667, height: 300 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(`${base}?seed=1&nointro`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(2500)
  if (touch) await page.touchscreen.tap(40, 20)
  else await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  await page.evaluate((t) => window.__spike.setTab(t), ABOUT)
  for (let p = 0; p < PAGES; p++) {
    await page.evaluate((i) => window.__spike.setAboutTop(i), p * 4); await page.waitForTimeout(500) // (Q646: the text scrolls; it used to be pages: PAGES = scroll positions, 4 lines apart)
    await page.screenshot({ path: shotPath(`screenshots/q574/${name}-about-${p + 1}.png`) })
  }
  await ctx.close()
}

const versions = readdirSync('docs/releases').filter((f) => /^\d+\.\d+\.\d+\.md$/.test(f)).map((f) => f.slice(0, -3)).sort((a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] })
const newest = versions[versions.length - 1]
for (const [name, vp] of [['desk', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  for (const [shot, path] of [['diary-index', 'releases/'], [`diary-${newest}`, `releases/${newest}/`]]) {
    const res = await page.goto(base + path)
    if (!res || !res.ok()) errors.push(`${path}: HTTP ${res?.status()}`)
    await page.waitForTimeout(400)
    await page.screenshot({ path: shotPath(`screenshots/q574/${name}-${shot}.png`), fullPage: shot !== 'diary-index' ? false : true })
  }
  await ctx.close()
}
console.log('errors', errors)
await browser.close(); await server.close()

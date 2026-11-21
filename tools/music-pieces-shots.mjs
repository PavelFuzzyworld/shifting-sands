// Pavel 2026-11-18: the pause menu's Sound tab with the piece list (music on): desktop 1280x720 and touch 800x330 / 667x375 -> screenshots/music-pieces-*.png.
// Run: CHROME_PATH=<headless chrome> node tools/music-pieces-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [label, viewport, query] of [...(process.env.SKIP_DESKTOP ? [] : [['desktop-1280x720', { width: 1280, height: 720 }, '']]), ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-667x375', { width: 667, height: 375 }, '&touch']]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?x=1&nointro${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.advance(1))
  await page.keyboard.press('KeyP')
  await page.waitForTimeout(400)
  await page.evaluate(() => window.__spike.setTab(1))
  await page.waitForTimeout(300)
  await page.screenshot({ timeout: 180000, path: shotPath(`screenshots/music-pieces-${label}-music-on.png`) })
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80) } // Music -> All pieces -> piece 1 (Reverie)
  await page.keyboard.press('Enter') // Reverie off
  await page.waitForTimeout(300)
  await page.screenshot({ timeout: 180000, path: shotPath(`screenshots/music-pieces-${label}-one-off.png`) })
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter') // Select all (one off) -> all on
  await page.waitForTimeout(100)
  await page.keyboard.press('Enter') // Deselect all
  await page.waitForTimeout(300)
  await page.screenshot({ timeout: 180000, path: shotPath(`screenshots/music-pieces-${label}-all-off.png`) })
  await page.close()
}
console.log('errors', errors.length, errors.slice(0, 5))
await browser.close(); await server.close()

// Q778 (Pavel 2026-11-28, 24 instruments): the pause menu's Sound tab with the Instrument row on a new instrument (Harpsichord), and By region with a new instrument in a region's row,
// desktop 1280x720 and phone landscape 844x390 -> screenshots/q778/.  Run: CHROME_PATH=<headless chrome> node tools/q778-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [label, viewport, query] of [['desktop-1280x720', { width: 1280, height: 720 }, ''], ['touch-844x390', { width: 844, height: 390 }, '&touch']]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?x=1&nointro${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.advance(1))
  await page.keyboard.press('KeyP'); await page.waitForTimeout(400)
  await page.evaluate(() => window.__spike.setTab(1)) // the Sound tab
  await page.waitForTimeout(300)
  const key = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await page.waitForTimeout(80) } }
  await key('ArrowDown', 5) // allSound, sound, musicOn, music, engine -> Instrument
  await page.waitForTimeout(200)
  await page.screenshot({ timeout: 180000, path: shotPath(`screenshots/q778/${label}-by-region.png`) })
  await key('ArrowDown', 5); await key('ArrowRight') // Forest: oboe -> strings
  await page.waitForTimeout(200)
  await page.screenshot({ timeout: 180000, path: shotPath(`screenshots/q778/${label}-by-region-forest-strings.png`) })
  await key('ArrowUp', 5); await key('ArrowLeft') // Instrument: By region -> Harpsichord
  await page.waitForTimeout(300)
  await page.screenshot({ timeout: 180000, path: shotPath(`screenshots/q778/${label}-harpsichord.png`) })
  await page.close()
}
console.log('errors', errors.length, errors.slice(0, 5))
await browser.close(); await server.close()

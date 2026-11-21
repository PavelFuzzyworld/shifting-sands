// Q449 / 2026-11-18 screenshots: the world map on a parchment with the legend (marks + ground colours together) -> screenshots/map-legend-*.png. Run: CHROME_PATH=<headless chrome> node tools/map-style-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const D = { width: 1280, height: 720 }
for (const [name, viewport, query, kind, part] of [['pad-ps', D, '&pad=playstation', 'on', 0], ['pad-ps-hidden', D, '&pad=playstation', 'off', 0], ['keys', D, '', 'on', 0], ['1766x1000', { width: 1766, height: 1000 }, '', 'on', 0], ['1024x600', { width: 1024, height: 600 }, '&pad=nintendo', 'on', 0], ['touch-800x330', { width: 800, height: 330 }, '&touch', 'on', 0], ['touch-800x330-part2', { width: 800, height: 330 }, '&touch', 'on', 1], ['touch-667x375', { width: 667, height: 375 }, '&touch', 'on', 0], ['touch-667x375-hidden', { width: 667, height: 375 }, '&touch', 'off', 0]]) {
  const page = await browser.newPage({ viewport })
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
  await page.goto(`${base}?x=1&nointro${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.evaluate(([k, p]) => { const s = window.__spike; s.exploreAll(500); s.setLegend(k, p); s.showMap(); s.setCursor(150, 380) }, [kind, part])
  await page.waitForTimeout(2200)
  await page.screenshot({ path: shotPath(`screenshots/map-legend-${name}.png`), timeout: 180000 })
  console.log(name, 'ok')
  await page.close()
}
console.log('errors', errors)
await browser.close(); await server.close()

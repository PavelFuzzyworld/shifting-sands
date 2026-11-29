// Q744 screenshots: the touch help callouts (the "?" button) on a phone, a tablet and (Q745) the smallest phone, 568x320 -> screenshots/<date>-q744-callouts-<w>x<h>.png.
// Run: CHROME_PATH=<headless chrome> nice -n 15 node tools/q744-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5744 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [w, h] of [[844, 390], [1180, 820], [568, 320]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })
  page.on('pageerror', (e) => errors.push(`${w}x${h}: ${e.message}`))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); localStorage.setItem('shift.settings.v1', JSON.stringify({ touchHelp: true })) } catch {} })
  await page.goto(`${base}?scene=storm-after&nointro&touch`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(3500)
  await page.screenshot({ path: shotPath(`screenshots/q744-callouts-${w}x${h}.png`) })
  await page.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

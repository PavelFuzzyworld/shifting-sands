// Q414 screenshots: messages stacked in play (one with the coin icon, one long quest line that wraps), desktop 1280x720 and touch 800x330 (`&touch`)
// -> screenshots/q414-messages-<desktop|touch>.png. Run: CHROME_PATH=<headless chrome> node tools/q414-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  const say = (t) => page.evaluate((x) => window.__spike.toast(x, 3), t)
  await say('Arrived at Saltwick'); await page.waitForTimeout(700)
  await say('Saltwick needs timber for its dock: load it at a working dock. New quest: Saltwick is marked on your map. Press R1 for quest info'); await page.waitForTimeout(700)
  await say('Pirate sighted near Saltwick'); await page.waitForTimeout(700)
  await say('Traveller is home: Saltwick 2/3  +40 '); await page.waitForTimeout(900)
  await page.screenshot({ path: shotPath(`screenshots/q414-messages-${label}.png`) })
  await ctx.close()
}
console.log(`errors: ${errors.length}`); errors.slice(0, 5).forEach((e) => console.log(' ', e))
await browser.close(); await server.close()

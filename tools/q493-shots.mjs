// Q493 screenshots: the lumber icon in text: a pickup toast ("+2 [logs] (4)"), the Logbook's Inventory tab, and the village shout list's "[logs] aboard" status line,
// desktop 1280x720 and a phone in portrait 390x844. node tools/q493-shots.mjs -> screenshots/q493/ (dated names; CHROME_PATH as in docs/develop.md).
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5493 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro&notitle&vessel=shipLarge`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(url)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(4000)
  await page.evaluate(() => { window.__spike.setTimber(4); window.__spike.setSpeed(0); window.__spike.toast('+2  (4)', 8) })
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath(`screenshots/q493/${name}-1-toast.png`) })
  await page.evaluate(() => { window.__spike.toast(' sold at Dune: +12 ', 8) })
  await page.waitForTimeout(600)
  await page.screenshot({ path: shotPath(`screenshots/q493/${name}-2-toast-sold.png`) })
  await page.keyboard.press('q')
  await page.waitForTimeout(800)
  for (let i = 0; i < 8 && (await page.evaluate(() => window.__spike.quests().page)) !== 'inventory'; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300) }
  await page.waitForTimeout(700)
  await page.screenshot({ path: shotPath(`screenshots/q493/${name}-3-inventory.png`) })
  await ctx.close()
}
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(url.replace('&vessel=shipLarge', ''))
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(4000)
  console.log(name, 'shout', await page.evaluate(() => window.__spike.shoutAt(1, [1], 2)))
  await page.waitForTimeout(2000)
  await page.screenshot({ path: shotPath(`screenshots/q493/${name}-4-village-shout.png`) })
  await ctx.close()
}
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close(); await server.close()

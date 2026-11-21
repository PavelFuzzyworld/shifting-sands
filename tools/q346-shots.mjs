// Q346 screenshots: the Quests menu on desktop (keyboard) and touch; checks that Q opens it, Enter sets the waypoint and closes it, R1-free keys.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
async function open(viewport, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(url)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(5000)
  await page.evaluate(() => { window.__spike.exploreAll(6000); window.__spike.setTimberJobs([2], 0) })
  await page.waitForTimeout(500)
  return page
}
const step = (page, ms = 800) => page.waitForTimeout(ms)

// Desktop, keyboard
let page = await open({ width: 1280, height: 720 }, false)
await page.keyboard.press('KeyQ'); await step(page)
let q = await page.evaluate(() => window.__spike.quests())
console.log('desktop open', JSON.stringify(q))
await page.screenshot({ path: shotPath('screenshots/q346-1-quests-desktop.png') })
await page.keyboard.press('ArrowDown'); await step(page, 300)
const sel = (await page.evaluate(() => window.__spike.quests())).sel
await page.keyboard.press('ArrowUp'); await step(page, 300)
await page.keyboard.press('Enter'); await step(page)
q = await page.evaluate(() => ({ q: window.__spike.quests(), wp: window.__spike.waypoint() }))
console.log('after Enter: open', q.q.open, 'sel after down', sel, 'waypoint', JSON.stringify(q.wp.waypoint), q.wp.hint)
await page.screenshot({ path: shotPath('screenshots/q346-2-waypoint-set.png') })
await page.keyboard.press('KeyQ'); await step(page)
await page.screenshot({ path: shotPath('screenshots/q346-3-waypoint-note.png') })
await page.keyboard.press('Escape'); await step(page)
console.log('after Esc open', (await page.evaluate(() => window.__spike.quests())).open)
await page.keyboard.press('KeyC'); await step(page) // the controls panel (keyboard rows include Q)
await page.screenshot({ path: shotPath('screenshots/q346-4-keys-panel.png') })
await page.context().close()

// Touch, phone landscape
page = await open({ width: 844, height: 390 }, true)
await page.touchscreen.tap(420, 300); await step(page)
await page.screenshot({ path: shotPath('screenshots/q346-5-touch-play.png') })
await page.evaluate(() => window.__spike.openQuests()); await step(page)
await page.screenshot({ path: shotPath('screenshots/q346-6-touch-quests.png') })
console.log('touch open', (await page.evaluate(() => window.__spike.quests())).open)
await page.context().close()

console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

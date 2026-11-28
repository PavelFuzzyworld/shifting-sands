// Q527 screenshots: the pause menu in the Kenney UI Pack's pieces and the game's colours, every tab, desktop and touch; also drags / taps a slider and reads the setting back.
// (TOUCH_DRAG_ONLY=1: only the touch finger-drag check; MOUSE_ONLY=1: skips the tab shots)
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q527-shots.mjs   (writes screenshots/q527/*.png)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q527', { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const TABS = ['game', 'sound', 'music', 'controls', 'display', 'about']
async function open(viewport, touch) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(url)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(2500)
  return page
}
const settle = (page) => page.waitForTimeout(700)
for (const [name, vp, touch] of process.env.MOUSE_ONLY || process.env.TOUCH_DRAG_ONLY ? [] : [['desk', { width: 1280, height: 720 }, false], ['desk1080', { width: 1920, height: 1080 }, false], ['desk800', { width: 800, height: 600 }, false], ['touch800', { width: 800, height: 330 }, true], ['touch667', { width: 667, height: 375 }, true], ['touch844', { width: 844, height: 390 }, true]]) {
  const page = await open(vp, touch)
  if (touch) await page.touchscreen.tap(40, 20) // (the Pause button, top left: harmless if it is elsewhere)
  else await page.keyboard.press('Escape')
  await settle(page)
  if (!(await page.evaluate(() => window.__spike.paused?.() ?? true))) console.log(name, 'not sure it is paused')
  for (let t = 0; t < TABS.length; t++) {
    await page.evaluate((i) => window.__spike.setTab(i), t); await settle(page)
    await page.screenshot({ path: shotPath(`screenshots/q527/${name}-${TABS[t]}.png`) })
  }
  await page.context().close()
}
// mouse: click the Sound slider at 80 %, drag it to 20 %, read the setting back
if (!process.env.TOUCH_DRAG_ONLY) {
  const page = await open({ width: 1280, height: 720 }, false)
  await page.keyboard.press('Escape'); await settle(page)
  await page.evaluate(() => window.__spike.setTab(1)); await settle(page)
  const vol = () => page.evaluate(() => JSON.parse(localStorage.getItem([...Object.keys(localStorage)].find((k) => k.includes('settings')) ?? '') ?? '{}').soundVolume)
  console.log('before', await vol())
  // the Sound row is the first row of the Sound tab: scale 1, row centre y = 68 + 18 + 4 - 4 = ~86; the slider sits right of the label
  const rowY = 116 // (desktop menu scale 1.35: top 121.5 - 4 x 1.35 = ~116)
  for (const [x, to] of [[700, 640], [650, 700], [700, 1000]]) { await page.mouse.move(x, rowY); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.move(to, rowY, { steps: 4 }); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(300); console.log('after drag', x, '->', to, await vol()) }
  await page.screenshot({ path: shotPath('screenshots/q527/desk-sound-dragged.png') })
  await page.context().close()
}
// touch: press a finger on the Sound slider and drag it with CDP touch events, read the setting back
{
  const page = await open({ width: 844, height: 390 }, true)
  await page.touchscreen.tap(40, 20); await settle(page)
  await page.evaluate(() => window.__spike.setTab(1)); await settle(page)
  const cdp = await page.context().newCDPSession(page)
  const vol = () => page.evaluate(() => JSON.parse(localStorage.getItem([...Object.keys(localStorage)].find((k) => k.includes('settings')) ?? '') ?? '{}').soundVolume)
  const pt = (x, y) => [{ x, y, id: 1 }]
  console.log('touch before', await vol())
  for (const [x, to] of [[215, 262], [240, 175]]) {
    const y = Number(process.env.TOUCH_ROW_Y ?? 103)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x, y) }); await page.waitForTimeout(150)
    for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x + ((to - x) * i) / 6, y) }); await page.waitForTimeout(60) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(300)
    console.log('touch drag', x, '->', to, await vol())
  }
  await page.screenshot({ path: shotPath('screenshots/q527/touch844-sound-dragged.png') })
  await page.context().close()
}
console.log('errors', errors)
await browser.close(); await server.close()

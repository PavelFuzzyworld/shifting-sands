// Screenshots for the performance monitor UI (Q294 slice C) into screenshots/perf-*.png: the pause menu (desktop, 800x330 and 667x375 touch) with the report row (a local run;
// Q615: the row sends the report to Claude, there is no report panel any more: a press of it drops a PNG + JSON with `perfReport` in screenshots/inbox/) and the HUD quality label. Needs CHROME_PATH like tools/spike.mjs. Run: CHROME_PATH=<chrome-headless-shell> node tools/perf-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
mkdirSync('screenshots', { recursive: true })
const { touchLayout } = await server.ssrLoadModule('/src/input/touch.ts')
const open = async (viewport, query) => {
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?x=1&nointro${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.setControls(false))
  await page.waitForTimeout(1500)
  return { page, errors }
}
for (const [label, viewport, query] of [['menu-desktop', { width: 1280, height: 720 }, '&perfreport'], ['menu-800x330', { width: 800, height: 330 }, '&touch&perfreport'], ['menu-667x375', { width: 667, height: 375 }, '&touch&perfreport']]) {
  const { page, errors } = await open(viewport, query)
  if (query.includes('touch')) { const b = touchLayout(viewport.width, viewport.height, { top: 0, right: 0, bottom: 0, left: 0 }, 1).pause; await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2) } else await page.keyboard.press('KeyP')
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath(`screenshots/perf-${label}.png`) })
  console.log(label, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok', JSON.stringify(await page.evaluate(() => window.__spike.map())))
  if (label === 'menu-desktop') { // Q615: the row sends the report to Claude (a drop in screenshots/inbox/ with perfReport)
    await page.evaluate(() => window.__spike.sendReport())
    await page.waitForTimeout(2500)
    console.log('report sent to the inbox (see the toast and screenshots/inbox/)')
  }
  await page.close()
}
for (const [label, viewport, query] of [['hud', { width: 1280, height: 720 }, ''], ['hud-touch', { width: 800, height: 330 }, '&touch']]) {
  const { page, errors } = await open(viewport, query)
  await page.evaluate(() => window.__spike.setQualityLevel(5))
  await page.waitForTimeout(2000)
  await page.screenshot({ path: shotPath(`screenshots/perf-${label}.png`) })
  console.log(label, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok', JSON.stringify(await page.evaluate(() => window.__spike.quality())))
  await page.close()
}
await browser.close()
await server.close()

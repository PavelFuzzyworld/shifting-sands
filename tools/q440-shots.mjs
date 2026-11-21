// Q439 / Q440 screenshots: the dust-storm scenes and the finds' dig / search scenes -> screenshots/q440-*.png. Logs the storm strength at the ship and errors.
// Run: CHROME_PATH=<headless chrome> node tools/q440-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (scene) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => errors.push(`${scene}: ${e.message}`))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=${scene}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(1500)
  return page
}
for (const [scene, waits] of [['find-chest', [900, 2200, 3500, 5200]], ['find-wreck', [1500, 3500, 5000]], ['storm-after', [0]]]) {
  const page = await open(scene)
  if (scene !== 'storm-after') { await page.keyboard.down('KeyE'); await page.waitForTimeout(16000); await page.keyboard.up('KeyE') } // (a 1 s hold since 2026-11-18: headless runs about 4 game ticks a real second, so 1 game second takes ~15 s)
  let last = 0
  for (const w of waits) { await page.waitForTimeout(w - last); last = w; await page.screenshot({ path: shotPath(`screenshots/q440-${scene}-${w}.png`) }) }
  if (scene === 'storm-after') { await page.waitForTimeout(2000); await page.keyboard.press('KeyM'); await page.waitForTimeout(800); await page.screenshot({ path: shotPath('screenshots/q440-finds-map.png') }) } // the seen finds on the world map
  console.log(scene, 'ok')
  await page.close()
}
{ // the map with a storm in sight
  const page = await open('storm-coming')
  await page.waitForTimeout(6000)
  console.log('storm-coming', JSON.stringify(await page.evaluate(() => window.__spike.dust())))
  await page.keyboard.press('KeyM'); await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath('screenshots/q440-storm-map.png') })
  await page.close()
}
console.log('errors', errors.length, errors.slice(0, 5))
await browser.close(); await server.close()

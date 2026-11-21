// Q416 screenshots of the sail boats' moving sails: the player's sailboat from behind, from above and from the side (twice, 0.4 s apart, to see the flutter) and a
// village sail boat in crew-harbor's line-up (lying still: its sails flap). Writes screenshots/q416-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q416-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return page
}
{
  const page = await open('?x=1&vessel=sailboat')
  await page.waitForTimeout(5000)
  await page.evaluate(() => window.__spike.setControls?.(false))
  for (const [label, yaw, pitch, dist] of [['behind', 0.5, 0.25, 14], ['above', 0.5, 1.0, 16], ['side', Math.PI / 2, 0.15, 14], ['side-later', Math.PI / 2, 0.15, 14]]) {
    await page.evaluate(([y, p, d]) => window.__spike.view(y, p, d), [yaw, pitch, dist])
    await page.waitForTimeout(label === 'side-later' ? 400 : 2000)
    await page.screenshot({ path: shotPath(`screenshots/q416-sailboat-${label}.png`) })
  }
  await page.context().close()
}
{
  const page = await open('?scene=crew-harbor&auto')
  await page.evaluate(() => window.__spike.advance(1))
  await page.evaluate(() => window.__spike.setControls(false))
  const boat = (await page.evaluate(() => window.__spike.fleet())).find((f) => f.hull === 'sail')
  await page.evaluate((b) => { window.__spike.focus(b.x, b.y + 3, b.z); window.__spike.view(1.9, 0.5, 10) }, boat)
  await page.waitForTimeout(2000)
  await page.screenshot({ path: shotPath('screenshots/q416-skiff.png') })
  await page.context().close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

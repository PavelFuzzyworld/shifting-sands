// Q800 screenshots: Otto at the foot of the rebuilt lighthouse (builder stage 3), scene `lighthouse-rebuilt` on seeds 1 and others (?seed=): the ship is teleported to the work spot and the camera set from the sea side and close.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q800-shots.mjs [seed...]   Writes screenshots/q799/<date>-otto-seed<N>-*.png.
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const seeds = process.argv.slice(2).length ? process.argv.slice(2) : ['1', '6']
mkdirSync('screenshots/q799', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const seed of seeds) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); sessionStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(seed === '1' ? `${base}?scene=lighthouse-rebuilt` : `${base}?seed=${seed}&nointro`) // (seed 1: the scene; others: free sailing with the builder's stage 3 set by the dev hook)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(5000)
  if (seed !== '1') await page.evaluate(() => window.__spike.setLighthouseRepaired(true))
  const k = await page.evaluate(() => window.__spike.keepers())
  console.log('seed', seed, JSON.stringify(k))
  if (k[0]) {
    const { spot, stand } = k[0]
    const h = Math.atan2(stand.x - spot.x, stand.z - spot.z)
    await page.evaluate(([x, z, hh]) => window.__spike.teleport(x, z, hh, false), [spot.x, spot.z, h])
    await page.waitForTimeout(2500)
    for (const [name, yaw, pitch, dist] of [['sea', Math.PI, 0.3, 34], ['close', Math.PI, 0.2, 18]]) {
      await page.evaluate(([a, b, c]) => window.__spike.setCam(a, b, c), [yaw, pitch, dist]); await page.waitForTimeout(1200)
      await page.screenshot({ path: shotPath(`screenshots/q799/otto-seed${seed}-${name}.png`) })
    }
  }
  await ctx.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

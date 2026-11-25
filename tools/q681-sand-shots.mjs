// Q681 (shifting dunes): the same view of the dunes biome at sand time 0, a quarter period and half a period (crests where the
// troughs were), via ?sand= at load and the setSand hook: screenshots/<date>-q681-sand-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q681-sand-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5208 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => [] })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
for (const [name, t, how] of [['0', 0, 'url'], ['480-url', 480, 'url'], ['240-hook', 240, 'hook'], ['480-hook', 480, 'hook']]) {
  if (how === 'url' || name === '240-hook') {
    await page.goto(`${base}?scene=biome-dunes&nointro${how === 'url' ? `&sand=${t}` : ''}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
    await page.evaluate(() => window.__spike.setTime(150))
    await page.waitForTimeout(3000)
  }
  if (how === 'hook') { await page.evaluate((s) => window.__spike.setSand(s), t); await page.waitForTimeout(1500) }
  out[name] = await page.evaluate(() => ({ ...window.__spike.sand(), ship: { x: window.__spike.sim().x, z: window.__spike.sim().z } }))
  await page.screenshot({ path: shotPath(`screenshots/q681-sand-${name}.png`) })
}
console.log(JSON.stringify(out), errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

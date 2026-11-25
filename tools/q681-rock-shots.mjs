// Q681 slice 2 (rocks on the floor): a sand rock on open dunes near the start of world 1 (rocks-sand-c at (119, 403)), with the
// camera on it at sand times 0, 240, 480 and 720 (a crest passes over its mound and a trough uncovers it; the rock stays put):
// screenshots/<date>-q681-rock-<t>.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q681-rock-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5209 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?seed=1&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
await page.evaluate(() => window.__spike.setTime(150))
await page.waitForTimeout(4000)
for (const t of [0, 240, 480, 720]) {
  out[t] = await page.evaluate(async (s) => {
    window.__spike.setSand(s)
    const { heightAt, groundFloorAt } = await import('/src/sim/terrain.ts')
    window.__spike.focus(119, heightAt(1, 119, 403) + 4, 403)
    return { sand: window.__spike.sand(), ground: +heightAt(1, 119, 403).toFixed(2), floor: +groundFloorAt(1, 119, 403).toFixed(2) }
  }, t)
  await page.waitForTimeout(2000)
  await page.screenshot({ path: shotPath(`screenshots/q681-rock-${t}.png`) })
}
console.log(JSON.stringify(out), errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

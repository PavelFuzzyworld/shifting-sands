// Q681 slice 4 (the dunes move): world 1's sand rock near the start (119, 403) and the dunes round it, before and after an
// 8 s debug forward scrub (hold ` + .: the sand time runs 60x, 28 m of drift a day), so the chunks are re-meshed a few a
// frame (the incremental path, not setSand's full rebuild). Prints the sand time, the frame's re-meshes and how far the
// drawn ground (the chunk mesh) is off the true ground at a few points after it settles: screenshots/<date>-q681-drift-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q681-drift-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5213 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?seed=1&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
await page.evaluate(() => { window.__spike.setTime(150); window.__spike.teleport(150, 380, 1.2) })
await page.waitForTimeout(4000)
const check = () => page.evaluate(async () => {
  const pts = [[119, 403], [140, 420], [100, 380], [160, 360], [90, 430]]
  const off = pts.map(([x, z]) => { const g = window.__spike.groundCheck(x, z); return g.mesh === undefined ? null : +(g.mesh - g.exact).toFixed(3) })
  return { sand: +window.__spike.sand().t.toFixed(1), drift: +window.__spike.sand().drift.toFixed(2), meshOff: off }
})
const shoot = async (label) => {
  await page.evaluate(async () => { const { heightAt } = await import('/src/sim/terrain.ts'); window.__spike.focus(119, heightAt(1, 119, 403) + 4, 403) })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath(`screenshots/q681-drift-${label}.png`) })
}
out.before = await check()
await shoot('0-before')
await page.keyboard.down('Backquote'); await page.keyboard.down('Period')
await page.waitForTimeout(8000)
await page.keyboard.up('Period'); await page.keyboard.up('Backquote')
await page.waitForTimeout(3000) // (the re-mesh catches up)
out.after = await check()
await shoot('1-after-scrub')
console.log(JSON.stringify(out), errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

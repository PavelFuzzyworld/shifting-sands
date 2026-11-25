// The waypoint's far beacon behind a village (Pavel 2026-11-25, drop screenshots/inbox/2026-11-25-094652: it showed through the
// village between it and the ship): restores that drop and shoots the view.
// screenshots/<date>-waypoint-sight-<stem>.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/waypoint-sight-shots.mjs [stem]
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const stem = process.argv[2] ?? '2026-11-25-094652'
const server = await createServer({ server: { port: 5210 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => [] })
const page = await ctx.newPage(); page.on('pageerror', (e) => { if (!e.message.includes('?restore=')) errors.push(e.message) })
await page.goto(`${base}?restore=${stem}`)
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
await page.waitForTimeout(6000)
await page.screenshot({ path: shotPath(`screenshots/waypoint-sight-${stem}.png`) })
// then through the spyglass at the waypoint (3x), as in the 2026-11-25 drops
const wp = await page.evaluate(() => { try { const r = JSON.parse(Object.entries(localStorage).find(([k]) => k.includes('waypoint'))?.[1] ?? 'null'); return r ? { x: r[1], z: r[2] } : null } catch { return null } })
if (wp) {
  await page.evaluate(async (w) => { window.__spike.openGlassNow(); const { heightAt } = await import('/src/sim/terrain.ts'); window.__spike.aimGlassAt(w.x, heightAt(1, w.x, w.z) + 30, w.z); window.__spike.glassZoomTo(3) }, wp)
  await page.waitForTimeout(3000)
  await page.screenshot({ path: shotPath(`screenshots/waypoint-sight-${stem}-glass.png`) })
}
const info = await page.evaluate(() => ({ sim: (({ x, z, heading }) => ({ x, z, heading }))(window.__spike.sim()) }))
console.log(JSON.stringify(info), errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

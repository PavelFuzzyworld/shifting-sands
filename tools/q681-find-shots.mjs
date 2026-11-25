// Q681 slice 3 (chests and wrecks settle into the drifting dunes): scatter chest 15 of world 1 (on open dunes at (346, 597)),
// with the ship parked beside it and the camera on it at four sand times: as made (0), half covered, the deepest a crest buries
// it, and uncovered again by the next trough. Prints each time's cover, whether it is exposed / hidden and whether its map
// mark shows (it is seen at 0 from the ship): screenshots/<date>-q681-find-<label>.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q681-find-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const ID = 15
const server = await createServer({ server: { port: 5211 }, logLevel: 'error' })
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
await page.waitForTimeout(3000)
// The four sand times, from the find's own lie over two dune periods.
const times = await page.evaluate(async (id) => {
  const { scatterFinds, findLie } = await import('/src/sim/finds.ts')
  const f = scatterFinds(1).find((q) => q.id === id)
  const lie = (t) => findLie(1, f, t)
  let deep = 0
  for (let t = 0; t < 2000; t += 5) if (lie(t).cover > lie(deep).cover) deep = t
  let half = 0
  for (let t = 0; t < deep; t += 5) if (Math.abs(lie(t).cover - 0.4) < Math.abs(lie(half).cover - 0.4)) half = t
  let after = deep
  while (after < deep + 2000 && !lie(after).exposed) after += 5
  window.__spike.teleport(f.x + 24, f.z + 6, Math.atan2(24, 6))
  return { f: { x: f.x, z: f.z }, list: [['0-made', 0], ['1-half', half], ['2-buried', deep], ['3-uncovered', after]] }
}, ID)
await page.waitForTimeout(2000)
for (const [label, t] of times.list) {
  await page.evaluate(async ({ s, f }) => {
    window.__spike.setSand(s)
    const { heightAt } = await import('/src/sim/terrain.ts')
    window.__spike.focus(f.x, heightAt(1, f.x, f.z) + 1, f.z)
  }, { s: t, f: times.f })
  await page.waitForTimeout(2500) // (the finds re-lie once a second)
  out[label] = await page.evaluate((id) => ({ sand: window.__spike.sand().t, find: window.__spike.findsNow().find((q) => q.id === id) }), ID)
  await page.screenshot({ path: shotPath(`screenshots/q681-find-${label}.png`) })
}
console.log(JSON.stringify(out, null, 1), errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

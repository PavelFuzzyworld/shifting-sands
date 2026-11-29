// Q763 / Q764 screenshots: the lighthouse beam at night with the world frozen, seen from the side where it is clear (seed 1's mesa lighthouse), where it runs into a rock village's plateau (the outcrop lighthouse; beam
// 4.6 rad is cut about 120 m out) and from the lamp's side looking down a cut beam. Output screenshots/q764/<date>-<label>-<name>.png; label = env LABEL (default 'after').
// 'before' (HEAD's drawing, for the comparison): `git show HEAD:src/render/lighthouses.ts > src/render/lighthouses.before.ts` then LABEL=before BEFORE=1 (delete the temp file afterwards).
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q764-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q764', { recursive: true })
const label = process.env.LABEL ?? 'after'
const plugins = process.env.BEFORE ? [{ name: 'before', enforce: 'pre', resolveId(id, importer) { return importer?.endsWith('/src/main.ts') && id === './render/lighthouses.ts' ? importer.replace('main.ts', 'render/lighthouses.before.ts') : null } }] : []
const server = await createServer({ server: { port: 5764 }, logLevel: 'error', plugins })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => [] })
await page.goto(`${base}?scene=lighthouse&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
await page.evaluate(() => window.__spike.advance(2))

// [name, lighthouse id, beam angle (rad), 'side' | 'along', distance along the beam of the camera's aim (m), camera offset (m), camera pitch (rad, default 0.12)]
const SHOTS = [
  ['clear-high', 0, 1.0, 'side', 110, 110, 0.5],
  ['rock-high', 1, 4.6, 'side', 90, 110, 0.5],
  ['clear-side', 0, 1.0, 'side', 110, 130],
  ['rock-side', 1, 4.6, 'side', 80, 130],
  ['rock-side-far', 1, 4.6, 'side', 120, 200],
  ['rock-along', 1, 4.6, 'along', 0, 70],
]
for (const [name, id, target, mode, along, off, pitch = 0.12] of SHOTS) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue
  await page.evaluate(async ([id, target]) => {
    const s = window.__spike, TAU = Math.PI * 2
    s.setFreeze(false)
    for (let i = 0; i < 80; i++) { // turn the beam to the wanted angle (advance runs 60 steps a second)
      const l = s.lighthouses()[id], d = (((target - l.angle) % TAU) + TAU) % TAU
      if (d < 0.03 || d > TAU - 0.03) break
      s.advance(Math.max(1 / 60, d / (TAU * 0.15)) * 0.9)
    }
  }, [id, target])
  const l = await page.evaluate((id) => window.__spike.lighthouses()[id], id)
  const dx = Math.cos(l.angle), dz = Math.sin(l.angle)
  // the camera orbits a point on the beam (`along` m out, at the lamp's height) from `off` m: to its left for 'side' (looking across it), behind the lamp for 'along' (looking down it)
  const yaw = mode === 'side' ? Math.atan2(-dz, dx) : Math.atan2(-dx, -dz)
  await page.evaluate(([x, z]) => { window.__spike.teleport(x, z, 0, false); window.__spike.advance(3) }, [l.x + dx * along, l.z + dz * along]) // (the ship goes to the aim point so the props round it stream in)
  await page.waitForTimeout(2500)
  await page.evaluate(([x, y, z, yaw, off, tod, pitch]) => { const s = window.__spike; s.setTime(tod); s.focus(x, y, z); s.view(yaw - s.sim().heading, pitch, off); s.setFreeze(true) }, [l.x + dx * along, l.lamp.y - 4, l.z + dz * along, yaw, off, Number(process.env.TOD ?? 340), pitch])
  await page.waitForTimeout(3500)
  console.log(name, 'angle', l.angle.toFixed(2))
  await page.screenshot({ path: shotPath(`screenshots/q764/${label}-${name}.png`) })
}
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

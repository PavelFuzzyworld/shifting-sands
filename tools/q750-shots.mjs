// Q750 screenshots: the sailboat has a hull (the hull bar on desktop and on a phone), a ship of the pirate line fires on it in `?scene=pirate-line`, the sailboat sinking, and the loss scene's coins line.
// Writes screenshots/q750/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q750-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q750', { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport, touch = false) => {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript(() => { navigator.getGamepads = () => [] })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q750/${name}.png`) })

// 1. the hull bar: the sailboat in the line scene, whole (5/5) and hurt (3/5), desktop and phone
for (const [name, vp, touch] of [['hull-desktop-1280x720', { width: 1280, height: 720 }, false], ['hull-phone-844x390', { width: 844, height: 390 }, true]]) {
  const page = await open('?scene=pirate-line&nointro' + (touch ? '&touch' : ''), vp, touch)
  await page.evaluate(() => window.__spike.setHull(3))
  await page.waitForTimeout(7000)
  await shot(page, name)
  await page.context().close()
}

// 2. the line fires: teleport 55 m from a line ship, facing it; the fight opens by itself (no panel), the toast warns
const page = await open('?scene=pirate-line&nointro', { width: 1280, height: 720 })
await page.waitForTimeout(6000)
const ls = await page.evaluate(() => window.__spike.pirates().ships.filter((p) => p.id >= 2000).map((p) => ({ id: p.id, x: p.x, z: p.z, state: p.state })))
console.log('line ships', JSON.stringify(ls))
const t = await page.evaluate(() => { const s = window.__spike.pirates().ships.filter((p) => p.id >= 2000)[0]; const me = window.__spike.shipPos(); const dx = s.x - me.x, dz = s.z - me.z, d = Math.hypot(dx, dz); const k = (d - 55) / d; return { x: me.x + dx * k, z: me.z + dz * k, heading: Math.atan2(-dx, -dz) } })
await page.evaluate((t) => { window.__spike.teleport(t.x, t.z, t.heading, false); window.__spike.view(0.6, 0.3, 40) }, t)
await page.waitForTimeout(4000)
console.log('fight', await page.evaluate(() => JSON.stringify(window.__spike.fight())))
await shot(page, 'under-fire')
// 3. sunk: the line ship's hits land (the sailboat is left one hit from the bottom), then the sinking
await page.evaluate(() => window.__spike.fightTweak('you:0', { hull: 1 }))
await page.evaluate(() => window.__spike.setCoins(100))
// (the line ship steers itself in real time: wait for it to come alongside and land its hits; the headless frame rate is low, so this takes a while)
for (let i = 0; i < 100; i++) {
  await page.waitForTimeout(2000)
  const st = await page.evaluate(() => { const f = window.__spike.fight(); const me = f?.ships?.find((s) => s.id === 'you:0'); return { over: f?.over ?? null, hull: me?.stats.hull, out: !!window.__spike.outScene() } })
  if (i % 5 === 0) console.log('wait', i, JSON.stringify(st))
  if (st.over || st.out) break
}
// (the sinking plays out in view before the black: the shots are a few seconds apart, the headless frame rate being low)
for (let i = 1; i <= 6; i++) { await shot(page, `sinking-${i}`); await page.waitForTimeout(2500) }
// 4. the loss scene: the beats one by one; the lumber / coins line
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(3500)
  console.log('scene', await page.evaluate(() => JSON.stringify(window.__spike.outScene())))
  await shot(page, `loss-${i}`)
  await page.keyboard.press('Enter')
}
console.log('errors', errors.length ? errors : 'none')
await browser.close()
await server.close()

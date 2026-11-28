// Q558 S1 / Q580 screenshots: the dust storm's LOOK and FEEL. The wall seen from outside (scene storm-wall: thin weather dust, a grown storm 200 m ahead; and closer), the inside (scene storm-inside: very strong, about 50 m of sight, brown light,
// no sun), a storm coming in clear air (scene storm-coming) and the Q518 region storm's wall. Desktop 1280x720 and touch 844x390 -> screenshots/q558/<date>-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q558-shots.mjs [wall|inside|coming|region|fury|map]
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q558', { recursive: true })
const server = await createServer({ server: { port: 5558 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(4500)
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q558/${name}.png`) })
const SIZES = (process.env.QUICK ? (a) => a.slice(0, 1) : (a) => a)([['desktop-1280x720', '', { width: 1280, height: 720 }], ['touch-844x390', '&touch', { width: 844, height: 390 }]])
const only = process.argv[2]
const info = (page) => page.evaluate(() => { const s = window.__spike; return JSON.stringify({ dust: s.dust(), storm: (({ here, puffs, puff0, list }) => ({ here, puffs, puff0, st: list.map((t) => [Math.round(t.x), Math.round(t.z), Math.round(t.age)]) }))(s.storms()), cam: s.camNow().pos.map(Math.round) }) })
/** Faces the camera at the first storm. */
const faceStorm = (page, pitch, dist) => page.evaluate(({ pitch, dist }) => { const s = window.__spike, q = s.sim(), t = s.storms().list[0]; if (t) { const h = Math.atan2(-(t.x - q.x), -(t.z - q.z)); s.teleport(q.x, q.z, h, false) } s.view(0, pitch, dist) }, { pitch, dist })

// 1. the wall from outside: 200 m ahead (the scene), then pulled closer
if (!only || only === 'wall') for (const [name, extra, vp] of SIZES) {
  const page = await open(`scene=storm-wall&nointro${extra}`, vp)
  await page.waitForTimeout(2500)
  console.log('wall', name, await info(page))
  await shot(page, `storm-wall-${name}`)
  await page.evaluate(() => window.__spike.view(0, 0.07, 45)); await page.waitForTimeout(1200)
  await shot(page, `storm-wall-level-${name}`)
  await page.evaluate(() => { const s = window.__spike, q = s.sim(), t = s.storms().list[0], d = Math.hypot(t.x - q.x, t.z - q.z); const k = 180 / d; s.teleport(q.x + (t.x - q.x) * (1 - k) * 0.55, q.z + (t.z - q.z) * (1 - k) * 0.55, s.sim().heading, false) })
  await page.waitForTimeout(2500)
  await shot(page, `storm-wall-close-${name}`)
  await page.context().close()
}

// 2. inside: the scene starts in the core (and the same with strong weather dust under it)
if (!only || only === 'inside') for (const [name, extra, vp] of SIZES) {
  const page = await open(`scene=storm-inside&nointro${extra}`, vp)
  await page.waitForTimeout(3500)
  console.log('inside', name, await info(page))
  await shot(page, `storm-inside-${name}`)
  await page.evaluate(() => window.__spike.setDust(0.8))
  await page.waitForTimeout(1500)
  await shot(page, `storm-inside-dust-${name}`)
  await page.context().close()
}

// 3. coming, in clear air (the scene's own warning); the storm is made to face the camera
if (!only || only === 'coming') for (const [name, extra, vp] of SIZES.slice(0, 1)) {
  const page = await open(`scene=storm-coming&nointro${extra}`, vp)
  await faceStorm(page, 0.2, 34)
  await page.waitForTimeout(3000)
  console.log('coming', name, await info(page))
  await shot(page, `storm-coming-${name}`)
  await page.context().close()
}

// 4. the Q518 region storm: its wall from outside (beside the line), and inside
if (!only || only === 'region') for (const [name, extra, vp] of SIZES.slice(0, 1)) {
  const page = await open(`scene=pirate-line&nointro${extra}`, vp)
  await page.waitForTimeout(6000)
  await page.evaluate(() => { const s = window.__spike; s.teleport(-40, 418, Math.PI / 2, false); s.view(0, 0.25, 34); s.setDust(0.3) })
  await page.waitForTimeout(5000)
  console.log('region', name, await info(page))
  await shot(page, `region-wall-${name}`)
  await page.evaluate(() => { const s = window.__spike; s.teleport(-560, 560, Math.PI * 0.75, false); s.view(0, 0.25, 22) })
  await page.waitForTimeout(9000)
  console.log('region inside', name, await info(page))
  await shot(page, `region-inside-${name}`)
  await page.context().close()
}
// 5. Q558 S5 the Fury (scene storm-fury: a grown Fury 200 m ahead): a lightning ring on the sand (world frozen so it stays lit), the bolt, and the ship in the air during a pick-up
if (!only || only === 'fury') for (const [name, extra, vp] of SIZES.slice(0, 1)) {
  const page = await open(`scene=storm-fury&nointro${extra}`, vp)
  await page.waitForTimeout(1500)
  await page.evaluate(() => { const s = window.__spike; s.setFreeze(true); s.furyStrike(38, 10, 1.1); s.view(0, 0.5, 40) })
  await page.waitForTimeout(2500)
  console.log('fury ring', name, await page.evaluate(() => JSON.stringify(window.__spike.fury())))
  await shot(page, `fury-ring-${name}`)
  await page.evaluate(() => { const s = window.__spike; s.furyBolt(170, 30); s.view(0, 0.14, 30) })
  await page.waitForTimeout(150)
  await shot(page, `fury-bolt-${name}`)
  await page.evaluate(() => window.__spike.setFreeze(false))
  await page.waitForTimeout(500)
  await page.evaluate(() => { const s = window.__spike; s.furyLift(); s.view(0.9, 0.18, 36) })
  await page.evaluate(() => new Promise((res) => { const f = () => { const c = window.__spike.fury().carry; if (c && c.t >= 2.7) { window.__spike.setFreeze(true); res(c) } else requestAnimationFrame(f) }; f() }))
  await page.waitForTimeout(1500)
  console.log('fury carry', name, await page.evaluate(() => JSON.stringify(window.__spike.fury())))
  await shot(page, `fury-carry-${name}`)
  await page.context().close()
  // the same lift in the SAILBOAT (the visible boat is the fleet's, not the sand ship: it must hang in the air with its crew and logo)
  const boat = await open(`scene=storm-fury&nointro&vessel=sailboat${extra}`, vp)
  await boat.waitForTimeout(1500)
  await boat.evaluate(() => { const s = window.__spike; s.furyLift(); s.view(0.9, 0.18, 30) })
  await boat.evaluate(() => new Promise((res) => { const f = () => { const c = window.__spike.fury().carry; if (c && c.t >= 2.7) { window.__spike.setFreeze(true); res(c) } else requestAnimationFrame(f) }; f() }))
  await boat.waitForTimeout(1500)
  console.log('fury carry sailboat', name, await boat.evaluate(() => JSON.stringify(window.__spike.fury())))
  await shot(boat, `fury-carry-sailboat-${name}`)
  await boat.context().close()
}
// 6. Q741 the storms on the world map: a Squall and a Fury side by side would need two storms; one shot per tier instead (scene storm-wall = a Dust storm 200 m ahead, storm-fury = a Fury), the map opened with M
if (!only || only === 'map') for (const [scene, tag] of [['storm-wall', 'dust'], ['storm-fury', 'fury']]) {
  const page = await open(`scene=${scene}&nointro`, { width: 1280, height: 720 })
  await page.waitForTimeout(1500)
  await page.keyboard.press('KeyM'); await page.waitForTimeout(1200)
  await shot(page, `map-${tag}-desktop-1280x720`)
  await page.context().close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

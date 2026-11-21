// Q497 screenshots: the real-time fight's targeting panel. Writes screenshots/q497/*.png: the panel on desktop 1280x720 and on touch 800x330 / 667x375 / 844x390, a ball in flight with the panel closed, the HUD, the cooldown greying,
// the fire countdown, the Yield question and the outcome. Run: CHROME_PATH=<chrome-headless-shell> node tools/q497-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q497', { recursive: true })
const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport = { width: 1280, height: 720 }) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return page
}
const fightInfo = (page) => page.evaluate(() => { const f = window.__spike.fight(); return f ? { on: f.on, aim: f.aim, mode: f.mode, t: Math.round(f.t * 10) / 10, over: f.over?.how, entry: f.ui?.entry, target: f.ui?.target, labels: f.labels.length, flying: f.flying, ships: f.ships.map((s) => `${s.id}:${s.stats.hull}/${s.stats.hullMax} r${s.reload.toFixed(1)} fire ${s.fire ?? '-'}`) } : null })
const abeam = (page) => page.evaluate(() => { const p = window.__spike.pirates().ships[0]; window.__spike.teleport(p.x - 30, p.z, 0, false); window.__spike.placePirate(0, p.x, p.z, 0, 'stalk') }) // (the pirate 30 m to starboard, same heading: a broadside; the panel stays open and frozen)
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q497/${name}.png`) })

{ // desktop
  const page = await open('scene=battle&seed=1')
  await page.waitForTimeout(4000)
  await page.waitForTimeout(800)
  console.log('open', JSON.stringify(await fightInfo(page)))
  await shot(page, 'desktop-panel')
  // hold Enter: the focused row's ring fills, then the cannons fire
  // (the headless browser runs the game at a few frames a second: the 0.6 s hold takes a while; poll for its effect)
  await page.keyboard.down('Enter'); await page.waitForFunction(() => (window.__spike.fight()?.ui?.hold ?? 0) > 0.25, null, { timeout: 90000 })
  await shot(page, 'desktop-hold-half')
  await page.waitForFunction(() => { const f = window.__spike.fight(); return !f || !f.aim }, null, { timeout: 90000 }); await page.keyboard.up('Enter')
  await page.waitForTimeout(300)
  console.log('after fire', JSON.stringify(await fightInfo(page)))
  await shot(page, 'desktop-ball-in-flight')
  await page.waitForTimeout(2500)
  await shot(page, 'desktop-hud')
  console.log('later', JSON.stringify(await fightInfo(page)))
  await page.keyboard.press('f'); await page.waitForTimeout(500)
  await shot(page, 'desktop-reload-greyed')
  console.log('reopened', JSON.stringify(await fightInfo(page)))
  await shot(page, 'desktop-panel-minimap')
  await page.evaluate(() => { const m = window.__spike.sim(); window.__spike.placePirate(0, m.x - Math.sin(m.heading) * 40, m.z - Math.cos(m.heading) * 40, m.heading, 'engage') }) // (the pirate dead ahead of you: outside your zone)
  await page.waitForTimeout(1500)
  await shot(page, 'desktop-out-of-zone')
  await page.evaluate(() => { const m = window.__spike.sim(); window.__spike.placePirate(0, m.x + Math.cos(m.heading) * 30, m.z - Math.sin(m.heading) * 30, m.heading, 'engage') })
  await page.waitForTimeout(500)
  // the cannons are reloading: Left / Right on Cannons switch the ammunition, the D-pad (arrows) steps to Yield, a press opens its question
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300)
  for (let i = 0; i < 6 && (await page.evaluate(() => window.__spike.fight().ui.entry)) !== 'yield'; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400) }
  await page.keyboard.down('Enter'); await page.waitForTimeout(500); await page.keyboard.up('Enter'); await page.waitForTimeout(500)
  console.log('yield question', JSON.stringify(await page.evaluate(() => { const u = window.__spike.fight().ui; return { entry: u.entry, confirm: u.confirm, ammo: u.ammo } })))
  await shot(page, 'desktop-yield-question')
  await page.keyboard.press('Backspace'); await page.waitForTimeout(500)
  if (!(await page.evaluate(() => window.__spike.fight()?.aim))) { await page.keyboard.press('f'); await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 60000 }) } // (the panel must be open for the countdown shot)
  // the fire countdown (hull 0): over the ship and in the panel
  await page.evaluate(() => window.__spike.fightTweak('pir:0', { hull: 0, fire: 11 }))
  await page.waitForTimeout(800)
  await shot(page, 'desktop-fire-countdown')
  await page.evaluate(() => window.__spike.fightTweak('pir:0', { hull: 7, fire: undefined, morale: 1 }))
  // close: the pirate has no morale left and strikes at once: the outcome panel (Take their cargo / Let them go)
  await page.keyboard.press('f')
  await page.waitForFunction(() => window.__spike.fight()?.mode === 'outcome', null, { timeout: 90000 })
  await page.waitForTimeout(1500)
  console.log('outcome', JSON.stringify(await fightInfo(page)))
  await shot(page, 'desktop-outcome')
  await page.context().close()
}

if (!process.env.ONLY) for (const [w, h] of [[800, 330], [667, 375], [844, 390]]) {
  const page = await open('scene=battle&seed=1&touch', { width: w, height: h })
  await page.waitForTimeout(4000)
  await page.waitForTimeout(800)
  console.log('touch', w, h, JSON.stringify(await fightInfo(page)))
  console.log('layout', w, h, JSON.stringify(await page.evaluate(() => { const f = window.__spike.fight(); return f?.layout })))
  await shot(page, `touch-${w}x${h}`)
  await page.keyboard.down('Enter'); await page.waitForFunction(() => { const f = window.__spike.fight(); return !f || !f.aim }, null, { timeout: 120000 }); await page.keyboard.up('Enter')
  await page.waitForTimeout(1200)
  await shot(page, `touch-hud-${w}x${h}`)
  await page.context().close()
}

if (!process.env.ONLY) { // approach: the AIM button appears within 120 m (touch); at 70 m the fight starts by itself, without a freeze
  const page = await open('scene=battle-approach&seed=1&touch', { width: 800, height: 330 })
  await page.waitForTimeout(3000)
  await page.evaluate(() => { const p = window.__spike.pirates().ships[0]; window.__spike.teleport(p.x, p.z + 100, 0, false); window.__spike.placePirate(0, p.x, p.z, 0, 'stalk') })
  await page.waitForTimeout(3500)
  console.log('approach 100 m', JSON.stringify(await fightInfo(page)))
  await shot(page, 'touch-aim-button')
  await page.evaluate(() => { const p = window.__spike.pirates().ships[0]; window.__spike.teleport(p.x, p.z + 60, 0, false) })
  await page.waitForFunction(() => window.__spike.fight()?.on, null, { timeout: 60000 })
  await page.waitForTimeout(2500)
  console.log('approach 60 m', JSON.stringify(await fightInfo(page)))
  await shot(page, 'touch-fight-live')
  await page.context().close()
}

console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

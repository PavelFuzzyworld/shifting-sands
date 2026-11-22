// Q525 screenshots: a touch fight toast clear of the buttons (4 sizes), the surrender -> Take outcome with the repair line, the stripped hulk in the world. Writes screenshots/q525/*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q525-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q525', { recursive: true })
const server = await createServer({ server: { port: 5525 }, logLevel: 'error' })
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
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(4800)
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q525/${name}.png`) })

// 1. the toast during a touch fight (and desktop): hit by the pirate's ball
for (const [name, query, viewport] of process.env.SKIP_TOAST ? [] : [['desktop-1280x720', 'scene=battle&seed=1', { width: 1280, height: 720 }], ['touch-800x330', 'scene=battle&seed=1&touch', { width: 800, height: 330 }], ['touch-667x375', 'scene=battle&seed=1&touch', { width: 667, height: 375 }], ['touch-844x390', 'scene=battle&seed=1&touch', { width: 844, height: 390 }]]) {
  const page = await open(query, viewport)
  await page.keyboard.down('Enter'); await page.waitForFunction(() => { const f = window.__spike.fight(); return !f || !f.aim }, null, { timeout: 120000 }); await page.evaluate(() => { window.__spike.endShowNow(); if (window.__spike.fight()?.mode !== 'outcome') window.__spike.closeAimNow() }); await page.keyboard.up('Enter') // (Q585: the action is shown first, the panel comes back after it: finish the show, close the panel)
  await page.evaluate(() => window.__spike.fightAdvance(1.5))
  await page.waitForTimeout(900)
  await shot(page, `${name}-toast`)
  await page.context().close()
}

// 2. surrender -> Take (the hull is damaged first): the outcome panel, then the scene with the repair line, then the hulk
{
  const page = await open('scene=battle&seed=1', { width: 1280, height: 720 })
  await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 60000 }) // (a scene with a battle opens the panel by itself)
  await page.keyboard.down('Enter'); await page.waitForFunction(() => { const f = window.__spike.fight(); return !f || !f.aim }, null, { timeout: 120000 }); await page.evaluate(() => { window.__spike.endShowNow(); if (window.__spike.fight()?.mode !== 'outcome') window.__spike.closeAimNow() }); await page.keyboard.up('Enter') // (Q585: the action is shown first, the panel comes back after it: finish the show, close the panel) // (the first shot: the fight is on)
  await page.evaluate(() => { const s = window.__spike; s.fightTweak('you:0', { hull: 6 }); s.setHull(6); s.fightTweak('pir:0', { hull: 7, morale: 0 }) })
  await page.evaluate(() => window.__spike.fightAdvance(20))
  console.log('after', JSON.stringify(await page.evaluate(() => { const f = window.__spike.fight(); return f && { aim: f.aim, mode: f.mode, over: f.over, ships: f.ships.map((s) => [s.id, s.status, s.stats.hull, s.stats.morale]) } })))
  await page.waitForFunction(() => window.__spike.fight()?.mode === 'outcome', null, { timeout: 30000 })
  await page.waitForTimeout(1200)
  await shot(page, 'desktop-surrender-outcome')
  await page.evaluate(() => window.__spike.resolveFightNow('take')) // (a test scene's outcome panel offers only Again: settle it as Take their cargo)
  console.log('after take', JSON.stringify(await page.evaluate(() => ({ scene: window.__spike.outScene(), fight: !!window.__spike.fight() }))))
  await page.waitForFunction(() => window.__spike.outScene(), null, { timeout: 20000 })
  await page.waitForTimeout(3500)
  console.log('outScene', JSON.stringify(await page.evaluate(() => window.__spike.outScene())), 'hull', await page.evaluate(() => window.__spike.pirates().hull))
  await shot(page, 'desktop-take-scene')
  for (let i = 0; i < 12 && (await page.evaluate(() => window.__spike.outScene())); i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(300); await page.keyboard.up('Enter'); await page.waitForTimeout(500) }
  await page.waitForTimeout(800)
  const info = await page.evaluate(() => window.__spike.pirates())
  console.log('pirates', JSON.stringify(info.ships.map((p) => ({ id: p.id, state: p.state, salvaged: p.salvaged, cargo: p.cargo, x: p.x, z: p.z }))), 'hull', info.hull)
  const h = info.ships.find((p) => p.state === 'beaten')
  if (h) { await page.evaluate((p) => window.__spike.teleport(p.x - 14, p.z + 14, -0.8, false), h); await page.waitForTimeout(1500); await page.evaluate(() => window.__spike.closeAimNow()) /* (the scene re-opens a fight by itself: close its panel) */; await page.waitForTimeout(1500); await shot(page, 'desktop-stripped-hulk') }
  const q = await page.evaluate(() => { const s = window.__spike; s.openQuests(); return s.quests() })
  await page.evaluate((n) => window.__spike.setBookTab(n), q.tabs.indexOf('news')); await page.waitForTimeout(600)
  const rows = await page.evaluate(() => window.__spike.quests().rows)
  const gi = rows.findIndex((r) => r.label.startsWith('+ Fight'))
  if (gi >= 0) { await page.evaluate((i) => window.__spike.chooseQuestRow(i), gi); await page.waitForTimeout(600); console.log('news', JSON.stringify((await page.evaluate(() => window.__spike.quests())).rows.map((r) => r.label))); await shot(page, 'desktop-news-opened') }
  await page.context().close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

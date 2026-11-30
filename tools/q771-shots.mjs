// Q771 screenshots (Pavel 2026-11-29: three named pirate ships, Romulus, Little Horn and Ursula): the spyglass on a named ship (its name, the crew's tilt), the first-sight title ("You've just seen" / "Romulus"),
// the targeting panel with the ship's name on its enemy block and Hail saying she will not give up, the Quests row "Sink <name>", the Mayor's bounty row; desktop 1280x720 and one phone size 844x390. Also prints the natural path
// in the real game (the story flag `stormLifted` set, the ships appear on their haunts out of view, a sighting plays the title once, the book and the ships survive a reload).
// Writes screenshots/q771/<date>-*.png (shotPath). Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q771-shots.mjs     (ONLY=natural | scenes | fight: one part)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q771', { recursive: true })
const server = await createServer({ server: { port: 5771 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport = { width: 1280, height: 720 }, touch = false, keep = false) => {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  // (a fresh world per context, once: a story key is seeded, since with ?nointro and none the story flags are never written)
  await ctx.addInitScript((k) => { navigator.getGamepads = () => []; try { if (!k && !sessionStorage.getItem('q771')) { localStorage.clear(); sessionStorage.setItem('q771', '1'); localStorage.setItem('shifting-sands:story:v1:seed1', '{"v":1,"intro":true}') } localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} }, keep)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q771/${name}.png`) })
const SIZES = [['desktop', { width: 1280, height: 720 }, false], ['touch-844x390', { width: 844, height: 390 }, true]]
const out = {}

if (process.env.ONLY !== 'natural' && process.env.ONLY !== 'fight') {
  for (const [label, vp, touch] of SIZES) {
    // 1. the spyglass on Romulus (the scene: the player's large ship 150 m from it, in clear sight), then the title scene, then the Quests row
    let page = await open(`?scene=named-pirate&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
    await page.waitForTimeout(5000)
    const ship = await page.evaluate(() => window.__spike.named().ships[0])
    out[`${label}:ship`] = ship
    await page.evaluate((s) => { window.__spike.openGlassNow() }, ship)
    await page.waitForTimeout(3500) // (the camera flies up to the masthead)
    await page.evaluate((s) => { const g = window.__spike.glass(); window.__spike.aimGlassAt(s.x, window.__spike.shipPos().y ?? 0, s.z); window.__spike.glassZoomTo(3) }, ship)
    await page.waitForTimeout(1500)
    out[`${label}:glass`] = await page.evaluate(() => { const g = window.__spike.glass(); return { focus: g.focus, lines: g.lines, cands: g.cands.map((c) => c.key) } })
    await shot(page, `${label}-spyglass`)
    await page.evaluate(() => window.__spike.closeGlassNow())
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.__spike.sightNamed(0))
    await page.waitForFunction(() => { const s = window.__spike.sight?.(); return !s || s.t >= s.length * 0.5 }, null, { timeout: 90000 })
    out[`${label}:sight`] = await page.evaluate(() => window.__spike.sight())
    await shot(page, `${label}-sight-title`)
    await page.evaluate(() => window.__spike.setNamedBook({ seen: [0] }))
    await page.waitForFunction(() => !window.__spike.sight?.(), null, { timeout: 90000 }).catch(() => {})
    await page.evaluate(() => window.__spike.openQuests())
    await page.waitForTimeout(1500)
    out[`${label}:named`] = await page.evaluate(() => window.__spike.named())
    await shot(page, `${label}-quests-row`)
    await page.context().close()
    // 2. the targeting panel against Ursula (the fight scene: her name heads the block; Hail says she will not give up)
    page = await open(`?scene=battle-named&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
    await page.waitForTimeout(6000)
    await page.evaluate(() => window.__spike.aimAt(0))
    await page.waitForTimeout(2500)
    out[`${label}:fight`] = await page.evaluate(() => { const f = window.__spike.fight(); return { on: f?.on, ships: f?.ships?.map((s) => s.id) } })
    await shot(page, `${label}-targeting-panel`)
    if (!touch) { await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(800); await shot(page, `${label}-targeting-interact`) } // (the Interact row focused: no Hail against a named ship, only Yield)
    await page.context().close()
    // 3. the Mayor's bounty row (any Mayor: the trophy scene's dock, two named ships sunk and not paid for)
    page = await open(`?scene=trophy-pay&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
    await page.waitForTimeout(5000)
    await page.evaluate(() => window.__spike.setNamedBook({ seen: [0, 1], taken: [0, 1] }))
    await page.waitForTimeout(1500)
    out[`${label}:mayor`] = await page.evaluate(() => ({ visit: window.__spike.visit().choices.map((c) => c.id), bounty: window.__spike.named().bounty }))
    await shot(page, `${label}-bounty-row`)
    await page.context().close()
  }
}

if (process.env.ONLY === 'fight') {
  // a fight against Ursula: her morale and crew are gone and her hull nearly so (an ordinary pirate would strike its colours): she fights on until she sinks; settled as a win, the book, the Log and the bounty follow
  const page = await open('?scene=battle-named&notitle&nointro', { width: 1280, height: 720 })
  await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 60000 })
  await page.evaluate(() => { const s = window.__spike; s.setNamedBook({ seen: [2] }); s.fightTweak('pir:1102', { hull: 2, morale: 0, crew: 0 }) })
  const status = () => page.evaluate(() => { const f = window.__spike.fight(); return f && { over: f.over, ships: f.ships.map((x) => [x.id, x.status, x.stats.hull, x.stats.morale, x.stats.crew]) } })
  out.fightStart = await status()
  await page.evaluate(() => window.__spike.fightAdvance(40))
  out.fight40 = await status()
  // (she patches the first fire at once, as any pirate would; the second finds the Patch cooling and she goes down)
  await page.evaluate(() => { window.__spike.fightTweak('pir:1102', { hull: 0, fire: 2 }) })
  await page.evaluate(() => window.__spike.fightAdvance(1))
  out.fightPatched = await status()
  await page.evaluate(() => { window.__spike.fightTweak('pir:1102', { hull: 0, fire: 1 }) })
  await page.evaluate(() => window.__spike.fightAdvance(10))
  out.fightEnd = await status()
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.__spike.resolveFightNow('take'))
  out.afterResolve = await page.evaluate(() => ({ named: window.__spike.named(), pirates: window.__spike.pirates().ships.map((p) => [p.id, p.state, p.cargo, p.hulk ?? null]) }))
  await page.context().close()
}

if (process.env.ONLY !== 'scenes' && process.env.ONLY !== 'fight') {
  // the natural path in the real game: the storm has lifted (the flag), the ships appear out of view, a sighting plays the title once, the book survives a reload
  let page = await open('?nointro&seed=1&vessel=shipLarge&notitle', { width: 1280, height: 720 })
  await page.waitForTimeout(4000)
  out.before = await page.evaluate(() => window.__spike.named())
  await page.evaluate(() => window.__spike.setStormLifted(true))
  await page.waitForTimeout(3000)
  out.afterLift = await page.evaluate(() => window.__spike.named())
  out.lineAfterLift = await page.evaluate(() => window.__spike.pirates().ships.filter((p) => p.id >= 2000).map((p) => [p.id, p.state])) // (the line is gone: nothing left)
  await page.evaluate(() => { window.__spike.teleport(-330, 250, Math.PI, false); window.__spike.view(0, 0.3, 40) })
  await page.waitForTimeout(5000)
  await shot(page, 'natural-empty-line')
  const h = out.afterLift.haunts[0], sh = out.afterLift.ships.find((s) => s.k === 0)
  await page.evaluate(() => window.__spike.view(0, 0.3, 34))
  await page.evaluate((s) => window.__spike.teleport(s.x + 40, s.z + 90, Math.PI, false), sh ?? h)
  await page.waitForFunction(() => !!window.__spike.sight?.() || window.__spike.named().book.seen.length > 0, null, { timeout: 120000 }).catch(() => console.log('no sighting'))
  await page.waitForTimeout(1500)
  out.sighting = await page.evaluate(() => ({ sight: window.__spike.sight(), named: window.__spike.named(), story: window.__spike.story() }))
  await shot(page, 'natural-sight')
  await page.waitForTimeout(4000)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide'))) // (the world is saved when the page goes)
  await page.reload()
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  await page.waitForTimeout(5000)
  out.afterReload = await page.evaluate(() => window.__spike.named())
  await page.context().close()
}
console.log(JSON.stringify(out, null, 1))
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

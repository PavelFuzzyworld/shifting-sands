// Q772 S0 screenshots (Pavel 2026-11-30: "let's keep just a light storm in place, even after the lighthouses are up"): the south-west storm from outside, FULL ('pirate-line') against LIGHT
// ('storm-light'), and from inside the light storm; desktop 1280x720 and one phone size 844x390. Also prints the light storm's side effects (strength, the sailboat's zone wind, the hide / outline limits).
// Writes screenshots/q772/<date>-*.png (shotPath). Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q772-shots.mjs     (ONLY=storm: this part; later slices add look | fight | crumble | ending)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q772', { recursive: true })
const server = await createServer({ server: { port: 5772 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport, touch) => {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q772/${name}.png`) })
const SIZES = [['desktop', { width: 1280, height: 720 }, false], ['touch-844x390', { width: 844, height: 390 }, true]].filter(([l]) => !process.env.SIZE || l.startsWith(process.env.SIZE))
const out = {}

if (!process.env.ONLY || process.env.ONLY === 'storm') {
  for (const [label, vp, touch] of SIZES) {
    for (const [scene, tag] of [['pirate-line', 'full'], ['storm-light', 'light']]) {
      const page = await open(`?scene=${scene}&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
      await page.waitForTimeout(6000)
      out[`${label}:${tag}:outside`] = await page.evaluate(() => { const s = window.__spike.storms(); return { region: s.region, puffs: s.puffs, here: s.here } })
      await shot(page, `${label}-storm-${tag}-outside`)
      if (tag === 'light') {
        // inside the line: the point along the ship's own way (either sign of the heading) where the storm first reads about the light level, then 40 m on (the start is outside, facing the line)
        const to = await page.evaluate(() => {
          const sim = window.__spike.sim(), st = window.__spike.storms()
          for (const dir of [1, -1]) for (let d = 100; d < 600; d += 10) { const x = sim.x + dir * Math.sin(sim.heading) * d, z = sim.z + dir * Math.cos(sim.heading) * d; if (st.strengthAt(x, z) > 0.1) return { x: sim.x + dir * Math.sin(sim.heading) * (d + 40), z: sim.z + dir * Math.cos(sim.heading) * (d + 40), h: sim.heading + (dir < 0 ? Math.PI : 0) } }
          return { x: sim.x, z: sim.z, h: sim.heading }
        })
        await page.evaluate((t) => window.__spike.teleport(t.x, t.z, t.h, false), to)
        await page.waitForTimeout(3500)
        out[`${label}:light:inside`] = await page.evaluate(() => { const s = window.__spike.storms(); return { region: s.region, here: s.here, at: window.__spike.sim() && [Math.round(window.__spike.sim().x), Math.round(window.__spike.sim().z)] } })
        await shot(page, `${label}-storm-light-inside`)
      }
      await page.context().close()
    }
  }
}
if (!process.env.ONLY || process.env.ONLY === 'look') { // Q772 S1: the pirate base by day and night, from the scene's 130 m, up close (a stand point 65 m out, level with the walls) and from the first stand point round the side
  for (const [label, vp, touch] of SIZES) {
    for (const [scene, tag] of [['base', 'day'], ['base-night', 'night']]) {
      const page = await open(`?scene=${scene}&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
      await page.waitForTimeout(6000)
      out[`${label}:${tag}`] = await page.evaluate(() => window.__spike.base())
      await page.evaluate(() => window.__spike.view(0, 0.2, 32)) // (a scene opened by its URL starts with the camera facing north: look the way the ship heads)
      await page.waitForTimeout(1500)
      await shot(page, `${label}-base-${tag}-far`)
      for (const name of ['near', 'side', 'close']) {
        const to = await page.evaluate((name) => { // the stand points are the open places 60..80 m out: the nearest is 'near', the one most off the gate's line is 'side'
          const b = window.__spike.base().spot, f = b.face, pts = b.stand.map(([x, z]) => ({ x, z, d: Math.hypot(x - b.x, z - b.z), t: Math.abs(Math.atan2(Math.sin(Math.atan2(z - b.z, x - b.x) - f), Math.cos(Math.atan2(z - b.z, x - b.x) - f))) }))
          if (name === 'close') return { x: b.x + Math.cos(f) * 36, z: b.z + Math.sin(f) * 36, h: Math.atan2(Math.cos(f), Math.sin(f)) } // (36 m out on the gate's line, facing the gate: on the ground in front of it, not on open water)
          const p = name === 'near' ? pts.sort((u, v) => u.d - v.d)[0] : pts.sort((u, v) => v.t - u.t)[0]
          return p ? { x: p.x, z: p.z, h: Math.atan2(p.x - b.x, p.z - b.z) } : null
        }, name)
        if (!to) { out[`${label}:${tag}:${name}`] = 'no stand point'; continue }
        await page.evaluate(([t, name]) => { window.__spike.teleport(t.x, t.z, t.h, false); window.__spike.view(0, name === 'close' ? 0.5 : 0.32, name === 'close' ? 34 : 40) }, [to, name]) // (the camera 40 m behind the ship (34 m and higher for 'close'), looking at the base)
        await page.waitForTimeout(3500)
        await shot(page, `${label}-base-${tag}-${name}`)
      }
      await page.context().close()
    }
  }
}
if (!process.env.ONLY || process.env.ONLY === 'sight') { // Q772 S1: the first-sight title scene ('You've just found / The pirate base'), the world map with its mark and legend row, and the Quests row
  for (const [label, vp, touch] of SIZES) {
    const page = await open(`?scene=base&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
    await page.waitForTimeout(4000)
    await page.evaluate(() => window.__spike.sightBase())
    await page.waitForTimeout(9000)
    await shot(page, `${label}-base-sight-orbit`)
    await page.waitForTimeout(9000)
    await shot(page, `${label}-base-sight-title`) // (the title comes with the circling at the end of the scene)
    await page.keyboard.press('Backspace'); await page.waitForFunction(() => !window.__spike.story().want && !document.querySelector('#nothing'), null, { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(16000) // (skip: the camera flies back, slowly in software rendering)
    await page.evaluate(() => window.__spike.teleport(-383, 354, Math.PI, false))
    await page.keyboard.down('Backquote'); await page.keyboard.press('KeyM'); await page.keyboard.up('Backquote') // (debug: reveal the whole map)
    await page.waitForTimeout(500)
    await page.keyboard.press('KeyM'); await page.waitForTimeout(1500)
    out[`${label}:map`] = await page.evaluate(() => window.__spike.map())
    await shot(page, `${label}-base-map`)
    await page.context().close()
  }
}
if (!process.env.ONLY || process.env.ONLY === 'fight') { // Q772 S3b: the fight with the pirate base: the targeting panel against the breakable walls, the unbreakable reason, a volley in flight, the sailboat's toast
  const openFight = async (query, vp, touch) => { // (no 'pirates leave you alone' here: the base must fire)
    const ctx = await browser.newContext({ viewport: vp, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
    await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
    await page.goto(`${base}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
    return page
  }
  const info = (page) => page.evaluate(() => window.__spike.baseFight())
  for (const [label, vp, touch] of SIZES) {
    const q = (scene) => `?scene=${scene}&notitle&nointro${touch ? '&touch' : ''}`
    // 1. breakable walls: the panel, then a volley from our guns
    let page = await openFight(q('base-fight'), vp, touch)
    await page.waitForFunction(() => window.__spike.baseFight().on, null, { timeout: 60000 })
    out[`${label}:fight:started`] = await info(page)
    await page.waitForTimeout(2500); await shot(page, `${label}-base-fight-live`)
    await page.evaluate(() => window.__spike.aimBase()); await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 30000 }); await page.waitForTimeout(1200)
    out[`${label}:fight:panel`] = await info(page)
    await shot(page, `${label}-base-fight-panel`)
    if (!touch) {
      await page.keyboard.down('Enter')
      await page.waitForFunction(() => !!window.__spike.fight()?.show, null, { timeout: 60000, polling: 50 }); await page.keyboard.up('Enter')
      for (const k of [1, 2, 3, 4, 5, 6]) { await page.waitForTimeout(150); await shot(page, `${label}-base-fight-volley${k}`) } // (our Fire at the walls: the balls leave our cannons on the show's clock)
      await page.waitForFunction(() => !!window.__spike.fight()?.aim, null, { timeout: 120000 }); await page.waitForTimeout(800)
      out[`${label}:fight:after-volley`] = await info(page)
      await shot(page, `${label}-base-fight-after`)
    }
    await page.context().close()
    // 1b. the base's own volley: the balls leave its gun towers (no panel: the fight runs live)
    page = await openFight(q('base-fight'), vp, touch)
    await page.waitForFunction(() => (window.__spike.fight()?.flying ?? 0) > 0, null, { timeout: 120000, polling: 30 })
    for (const k of [1, 2, 3, 4]) { await shot(page, `${label}-base-volley-theirs${k}`); await page.waitForTimeout(100) }
    out[`${label}:theirs`] = await page.evaluate(() => window.__spike.fight()?.flying)
    await page.context().close()
    // 2. unbreakable: the reason on the Cannons row, no hit chances
    page = await openFight(q('base-unbreakable'), vp, touch)
    await page.waitForFunction(() => window.__spike.baseFight().on, null, { timeout: 60000 })
    await page.evaluate(() => window.__spike.aimBase()); await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 30000 }); await page.waitForTimeout(1200)
    out[`${label}:unbreakable`] = await info(page)
    await shot(page, `${label}-base-unbreakable-panel`)
    await page.context().close()
    // 3. the sailboat: the toast and the base's balls
    page = await openFight(q('base-sailboat'), vp, touch)
    await page.waitForFunction(() => window.__spike.baseFight().on, null, { timeout: 60000 })
    await page.waitForTimeout(1500); await shot(page, `${label}-base-sailboat-toast`)
    await page.waitForTimeout(4000); await shot(page, `${label}-base-sailboat-balls`)
    out[`${label}:sailboat`] = await info(page)
    await page.context().close()
    // 4. the dinghy: the toast, then ONE volley a moment later (a hit is the usual loss)
    page = await openFight(q('base-sailboat') + '&vessel=dinghy', vp, touch)
    await page.waitForTimeout(1200); await shot(page, `${label}-base-dinghy-toast`)
    await page.waitForTimeout(6000); await shot(page, `${label}-base-dinghy-after`)
    out[`${label}:dinghy`] = await page.evaluate(() => ({ ...window.__spike.baseFight(), vessel: window.__spike.vessel().vessel }))
    await page.context().close()
  }
}
if (!process.env.ONLY || process.env.ONLY === 'crumble') { // Q772 S4: a damaged base at rest (hull 10 of 24, one gun a side: two towers silenced), a piece mid-fall as more damage lands, a silenced tower up close
  for (const [label, vp, touch] of SIZES) {
    const page = await open(`?scene=base-crumbled&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
    await page.waitForTimeout(6000)
    out[`${label}:crumbled:state`] = await page.evaluate(() => window.__spike.baseFalls())
    await page.evaluate(() => window.__spike.view(0, 0.2, 32))
    await page.waitForTimeout(1500)
    await shot(page, `${label}-base-crumbled-far`)
    const standNear = (gun) => page.evaluate((gun) => { // the middle (gun null) or tower `gun`, seen past the terrace's cliff and the rocks (__spike.clearView ray-casts from each tried camera; Pavel 2026-11-30), preferring the side the gate faces
      const s = window.__spike.baseFalls(), b = window.__spike.base().spot, t = gun === null ? { x: b.x, z: b.z } : s.towers.find((q) => q.gun === gun)
      const v = window.__spike.clearView(t.x, b.y + 8, t.z, { prefer: Math.atan2(t.z - b.z, t.x - b.x) || b.face, stopShort: gun === null ? 26 : 8, ignoreNear: 30, pitchPrefer: 0.35, side: 0.3 }) // (the walls stand out to the 22 m footprint: not tested; the base's circles have no top, so none of them counts as a blocker)
      return v && { at: [Math.round(v.x), Math.round(v.z)], pitch: +v.pitch.toFixed(2), clear: +v.clear.toFixed(2), seesShip: v.seesShip }
    }, gun).then((v) => { out[`${label}:view:${gun}`] = v; if (!v || v.clear < 1) console.warn(`no clear view of ${gun ?? 'the middle'} (${label})`, v) })
    await standNear(null); await page.waitForTimeout(3500)
    await shot(page, `${label}-base-crumbled-near`)
    const silenced = await page.evaluate(() => window.__spike.baseFalls().silenced)
    if (silenced.length) { await standNear(silenced[0]); await page.waitForTimeout(3500); await shot(page, `${label}-base-crumbled-silenced-tower`) }
    const working = await page.evaluate(() => window.__spike.baseFalls().towers.map((t) => t.gun).filter((g) => !window.__spike.baseFalls().silenced.includes(g)))
    if (working.length) { await standNear(working[0]); await page.waitForTimeout(3500); await shot(page, `${label}-base-crumbled-working-tower`) }
    // more damage: pieces FALL; frames across the second
    await standNear(null); await page.waitForTimeout(3000)
    out[`${label}:crumbled:hit`] = await page.evaluate(() => window.__spike.setBaseDamage(4, 0, 0))
    for (const k of [1, 2, 3, 4]) { await page.waitForTimeout(250); out[`${label}:fall${k}`] = await page.evaluate(() => { const s = window.__spike.baseFalls(); return { active: s.active, queue: s.queue } }); await shot(page, `${label}-base-crumbled-fall${k}`) }
    await page.waitForTimeout(3500)
    out[`${label}:crumbled:after`] = await page.evaluate(() => { const s = window.__spike.baseFalls(); return { active: s.active, queue: s.queue, fallen: s.fallen.length } })
    await shot(page, `${label}-base-crumbled-after`)
    await page.context().close()
  }
}
if (process.env.ONLY === 'balls') { // Q772 S3b: the base's balls leave its gun towers: the sailboat (it faces the base) takes the first volley, frames taken as fast as the page allows
  for (const [label, vp, touch] of SIZES) {
    const ctx = await browser.newContext({ viewport: vp })
    await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    await page.goto(`${base}?scene=base-sailboat&notitle&nointro`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
    await page.waitForFunction(() => (window.__spike.fight()?.flying ?? 0) > 0, null, { timeout: 120000, polling: 20 })
    for (const k of [1, 2, 3, 4, 5]) { await shot(page, `${label}-base-balls-theirs${k}`) }
    await ctx.close()
  }
}
console.log(JSON.stringify(out, null, 1))
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

// Screenshots of every test scene (PLAN §9) into screenshots/scenes/<name>.png: the scene is staged with ?scene=<name>&auto,
// its script is fast-forwarded (no rendering) to a few seconds in, and the frame is captured. Needs CHROME_PATH like tools/spike.mjs.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/screenshots.mjs [scene-name ...]
// Env for a close-up of one scene: SHOT_ADV=<seconds of script>, SHOT_VIEW=<yaw,pitch,dist>, SHOT_OUT=<file>, SHOT_SCALE=2 (device scale), SHOT_FOCUS=x,y,z (orbit a world point), SHOT_COLLISION=1 (draw the collision circles), SHOT_TOD=<seconds into the day>, SHOT_CLEAN=1 (hide the controls panel) (otherwise screenshots/scenes/<name>.png is written).
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const names = process.argv.slice(2)
const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}` // the port vite really got: 5197 is taken by a concurrent run, vite then moves on, and the old fixed URL pointed at the OTHER run's server (which dies when that run ends)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
mkdirSync('screenshots/scenes', { recursive: true })
// Every scene in src/sim/testScenes.ts, unless names are given on the command line.
const all = [...readFileSync('src/sim/testScenes.ts', 'utf8').matchAll(/^\s*\{ name: '([\w-]+)'/gm)].map((m) => m[1])
// Scenes whose default view (behind the ship) shows nothing of interest: [yaw round from behind the ship (rad), pitch, distance (m)].
const VIEWS = { 'village-home': [Math.PI, 0.5, 70], 'night-village': [Math.PI, 0.35, 60], 'village-night': [Math.PI, 0.4, 45], 'island-mesa': [-0.35, 0.2, 28], 'trade-ship': [2.6, 0.25, 30] }
// Scenes that should not run on before the picture (seconds of script to fast-forward; default 6).
const SECONDS = { 'village-home': 0, rim: 14, rocks: 4, 'green-props': 4, 'palm-grove': 12, 'island-green': 3, 'island-rock': 3, 'island-wooded': 3, 'island-spires': 3, 'island-mesa': 9, 'trade-ship': 12, 'trade-ship-blocked': 17 }
// Scenes shot without the controls panel.
const CLEAN = new Set(['fleet-harbor', 'liner-anchorage', 'skiffs', 'ghost-ship', 'night-fleet', 'crew-harbor'])
const list = names.length ? names.filter((n) => n !== 'minimap' && n !== 'mesa' && n !== 'crews' && n !== 'sink' && n !== 'rescue' && n !== 'trails' && n !== 'rift' && n !== 'outcrop' && n !== 'outcrop-life' && n !== 'forest' && n !== 'forest-life' && n !== 'lighthouse' && n !== 'lighthouse-far' && n !== 'homecoming' && n !== 'homecoming-whole' && n !== 'beds' && n !== 'garden') : all
if (names.includes('minimap')) { // the minimap (Q212): free sailing at the home village, desktop and touch (800x330), mid range heading up + far range north up. Writes screenshots/minimap-*.png only.
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    for (const [mode, northUp] of [['mid', false], ['far', true]]) {
      const page = await browser.newPage({ viewport })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => { navigator.getGamepads = () => [] })
      await page.goto(`${base}?x=1${query}`)
      await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
      await page.evaluate(([m, n]) => { window.__spike.exploreAll(500); window.__spike.setMinimap(m, n) }, [mode, northUp])
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `screenshots/minimap-${label}-${mode}.png` })
      console.log('minimap', label, mode, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
      await page.close()
    }
  }
}
if (names.includes('mesa')) { // the mesa from three angles, controls hidden: screenshots/mesa-{front,high,side}.png (for discussing the look; [yaw round from behind the ship, pitch, distance])
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=island-mesa&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => { window.__spike.advance(9); window.__spike.setControls(false) })
  for (const [label, v] of [['front', [-0.35, 0.2, 30]], ['high', [-0.6, 0.95, 56]], ['side', [-1.4, 0.3, 42]]]) {
    await page.evaluate((a) => window.__spike.view(...a), v)
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `screenshots/mesa-${label}.png` })
  }
  console.log('mesa ok')
  await page.close()
}
if (names.includes('crews')) { // the crews (Q274) close up in the crew-harbor scene: screenshots/chars-<hull>.png for every parked vessel (the camera orbits the vessel), chars-player.png (your ship's three)
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: process.env.CREW_PERF ? 1 : 2 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  if (process.env.SHOT_DEBUG) page.on('console', (m) => console.log('  console:', m.text()))
  await page.goto(`${base}?scene=crew-harbor&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => { window.__spike.advance(1); window.__spike.setControls(false) })
  const fleet = await page.evaluate(() => window.__spike.fleet())
  const ps = await page.evaluate(() => { const p = window.__spike.shipPos(), h = window.__spike.sim().heading; return { x: p.x + Math.sin(h) * 4.2, y: p.y + 4.5, z: p.z + Math.cos(h) * 4.2 } }) // the player's stern castle, where the three stand
  const shots = [['player', ps, [-2.5, 0.35, 5]], ...fleet.filter((f) => String(f.id).startsWith('L')).map((f) => [f.hull, f, [2.2, 0.35, f.hull === 'cargoA' ? 14 : 7]])]
  const only = process.env.CREW_ONLY?.split(',') // CREW_ONLY=row,speed: just those; CREW_VIEW=yaw,pitch,dist overrides the view (the files are then chars-<label>-x.png)
  for (const [label, f, v0] of shots) {
    if (only && !only.includes(label)) continue
    const v = process.env.CREW_VIEW ? process.env.CREW_VIEW.split(',').map(Number) : v0
    await page.evaluate(([f, v]) => { if (f) window.__spike.focus(f.x, f.y + (f.hull ? 1.2 : 0), f.z); else window.__spike.focus(); window.__spike.view(...v) }, [f, v])
    await page.waitForTimeout(2500)
    await page.screenshot({ path: process.env.CREW_VIEW ? `/tmp/chars-${label}-x.png` : `screenshots/chars-${label}.png` })
  }
  if (process.env.CREW_PERF) { // CREW_PERF=1: the frame rate with the characters and without (headless software GL: only the ratio means anything)
    await page.evaluate(() => window.__spike.view(0, 0.5, 30))
    const sample = async () => { await page.waitForTimeout(1500); const f = []; for (let i = 0; i < 6; i++) { await page.waitForTimeout(500); f.push(await page.evaluate(() => window.__spike.fps())) } return f.reduce((a, b) => a + b, 0) / f.length }
    const alive = await page.evaluate(() => window.__spike.characters())
    const withFps = await sample()
    await page.evaluate(() => window.__spike.charactersOff())
    const withoutFps = await sample()
    console.log(`perf: ${alive} characters alive, ${withFps.toFixed(1)} fps with, ${withoutFps.toFixed(1)} fps without`)
  }
  console.log('crews', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('sink')) { // the skiffs scene's boats seen from the side, one shot per hull that is in the bubble (the keel sink check): screenshots/chars-sink-<hull>.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=skiffs&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => { window.__spike.advance(8); window.__spike.setControls(false) })
  const seen = new Set()
  for (const f of await page.evaluate(() => window.__spike.fleet())) {
    if (!String(f.id).startsWith('s') || seen.has(f.hull)) continue
    seen.add(f.hull)
    await page.evaluate((f) => { window.__spike.focus(f.x, f.y + 0.8, f.z); window.__spike.view(Math.PI / 2 + f.heading - 0.0, 0.12, 9) }, f)
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `screenshots/chars-sink-${f.hull}.png` })
  }
  console.log('sink', [...seen].join(','), errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('rescue')) { // the stranded traveller (Q274 slice 3): the HUD hint, the camp, the boarding (press E), the rescued on the deck from several sides, the minimap and the world map: screenshots/rescue-*.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=stranded&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.advance(8))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/rescue-hint.png' }) // desktop: the Take aboard hint over the controls panel
  const st = await page.evaluate(() => window.__spike.stranded())
  const site = st.sites[0]
  await page.evaluate((s) => { window.__spike.setControls(false); window.__spike.focus(s.x, s.y + 1, s.z); window.__spike.view(0.6, 0.2, 7) }, site)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/rescue-camp.png' })
  await page.evaluate(() => { window.__spike.focus(); window.__spike.view(0, 0.5, 30); window.__spike.exploreAll(1500) })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/rescue-minimap.png' })
  await page.keyboard.press('KeyE')
  await page.waitForTimeout(3000)
  console.log('rescue state', JSON.stringify(await page.evaluate(() => window.__spike.stranded())))
  await page.waitForTimeout(3000)
  for (const [label, v] of [['deck-rear', [0.5, 0.55, 8]], ['deck-front', [2.7, 0.5, 8]], ['deck-high', [1.6, 1.1, 9]], ['deck-side', [-1.5, 0.3, 7]]]) { // orbit the deck (the sails hide it from straight behind)
    await page.evaluate((a) => { const p = window.__spike.shipPos(); window.__spike.focus(p.x, p.y + 2.8, p.z); window.__spike.view(...a) }, v)
    await page.waitForTimeout(2000)
    await page.screenshot({ path: `screenshots/rescue-${label}.png` })
  }
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/rescue-map.png' })
  console.log('rescue', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('homecoming') || names.includes('homecoming-whole')) { // homecoming (Q280): the "Bring home" hint, the landing walk (press E), the village with the newcomer, the maps with the 1/2 label and the person mark, and the touch HOME button: screenshots/homecoming-*.png
  const errors = []
  const open = async (scene, viewport = { width: 1280, height: 720 }, query = '') => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  if (names.includes('homecoming')) {
    const page = await open('homecoming')
    await page.evaluate(() => window.__spike.advance(1))
    await page.waitForTimeout(1500)
    console.log('homecoming start', JSON.stringify(await page.evaluate(() => window.__spike.homecoming())))
    await page.screenshot({ path: 'screenshots/homecoming-hint.png' })
    await page.evaluate(() => { window.__spike.exploreAll(900) })
    await page.keyboard.press('KeyM') // the map while the traveller is still aboard: the person mark by the house
    await page.waitForTimeout(1500)
    await page.screenshot({ path: 'screenshots/homecoming-map.png' })
    await page.keyboard.press('KeyM')
    await page.evaluate(() => { window.__spike.setControls(false); const h = window.__spike.homecoming(), p = window.__spike.shipPos(), q = h.piers[1]; window.__spike.focus((p.x + q.x) / 2, p.y + 2.5, (p.z + q.z) / 2); window.__spike.view(0.5, 0.3, 24) }) // from behind the ship: the deck, the pier and the village beyond
    await page.waitForTimeout(800)
    await page.keyboard.press('KeyE')
    await page.waitForTimeout(450)
    console.log('homecoming landing', JSON.stringify(await page.evaluate(() => window.__spike.homecoming().landing)))
    await page.screenshot({ path: 'screenshots/homecoming-walk.png' })
    await page.waitForFunction(() => window.__spike.homecoming().home.length > 0, null, { timeout: 90000 }) // (headless rendering is slow: the 1.5 s walk takes a while)
    await page.waitForTimeout(1500)
    const h = await page.evaluate(() => window.__spike.homecoming())
    console.log('homecoming after', JSON.stringify(h))
    await page.evaluate(() => { const q = window.__spike.homecoming().piers[1]; window.__spike.focus(q.x, q.y + 1.2, q.z); window.__spike.view(0.8, 0.25, 10) })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: 'screenshots/homecoming-village.png' })
    await page.keyboard.press('KeyM')
    await page.waitForTimeout(1500)
    await page.screenshot({ path: 'screenshots/homecoming-map-home.png' })
    await page.close()
    const touch = await open('homecoming', { width: 667, height: 375 }, '&touch')
    await touch.evaluate(() => window.__spike.advance(1))
    await touch.waitForTimeout(2000)
    await touch.screenshot({ path: 'screenshots/homecoming-touch.png' })
    await touch.close()
  }
  if (names.includes('homecoming-whole')) {
    const page = await open('homecoming-whole')
    await page.evaluate(() => { window.__spike.setControls(false); window.__spike.advance(30) })
    await page.waitForTimeout(1500)
    console.log('homecoming-whole', JSON.stringify(await page.evaluate(() => window.__spike.homecoming())))
    await page.screenshot({ path: 'screenshots/homecoming-whole.png' })
    await page.close()
  }
  console.log('homecoming', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('rift')) { // a rift (Q258): the lip at noon from the start, the bounce, along the canyon from a side, a close lip at 2x, the minimap and the world map: screenshots/rift-*.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=rift&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.setControls(false))
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/rift-lip.png' })
  const r = (await page.evaluate(() => window.__spike.rifts()))[0]
  await page.evaluate(() => window.__spike.advance(7))
  await page.waitForTimeout(1500)
  console.log('rift ship after 7 s', JSON.stringify(await page.evaluate(() => ({ p: window.__spike.shipPos(), s: window.__spike.sim() }))), 'rift', JSON.stringify(r))
  await page.screenshot({ path: 'screenshots/rift-bounce.png' })
  await page.evaluate((a) => { window.__spike.focus(a.x, 0, a.z); window.__spike.view(1.2, 0.45, 150) }, r)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/rift-along.png' })
  await page.evaluate((a) => { const p = window.__spike.shipPos(); const k = -(a.hw + 2) / Math.hypot(p.x - a.x, p.z - a.z); window.__spike.focus(a.x + (p.x - a.x) * k, 4, a.z + (p.z - a.z) * k); window.__spike.view(2.2, 0.3, 16) }, r) // the opposite lip from 16 m: a close look at its edge (the 2 m grid)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/rift-close.png' })
  await page.evaluate((a) => { window.__spike.teleport(a.x + a.hw + 45, a.z, 1.57); window.__spike.focus(); window.__spike.exploreAll(900) }, r)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/rift-minimap.png' })
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/rift-map.png' })
  console.log('rift', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('outcrop')) { // a rock village (Q286): the approach at noon, the bounce off its wall, the staircase close up, the plateau from above and from the side, the minimap and the world map: screenshots/outcrop-*.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=outcrop&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.setControls(false))
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-front.png' })
  const o = (await page.evaluate(() => window.__spike.outcrops()))[0]
  console.log('outcrop', JSON.stringify({ x: o.x, z: o.z, w: o.w, d: o.d, tiers: o.tiers, baseY: o.baseY, stairs: o.stairs, spots: o.spots.length }))
  await page.evaluate(() => window.__spike.advance(7))
  await page.waitForTimeout(1500)
  console.log('outcrop ship after 7 s', JSON.stringify(await page.evaluate(() => ({ p: window.__spike.shipPos(), s: window.__spike.sim() }))))
  await page.screenshot({ path: 'screenshots/outcrop-bounce.png' })
  const top = o.baseY + o.tiers * 2
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top, a.z); window.__spike.view(2.4, 1.0, 40) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-top.png' })
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top * 0.5, a.z); window.__spike.view(0.9, 0.25, 45) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-side.png' })
  const s0 = o.spots.find((q) => q.kind === 'stair')
  await page.evaluate((a) => { window.__spike.teleport(a.x + 80, a.z, 1.57); window.__spike.focus(a.x, a.y, a.z); window.__spike.view(1.6, 0.5, 16) }, s0)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-stairs.png' })
  await page.evaluate((a) => { window.__spike.teleport(a.x + 60, a.z, 1.57); window.__spike.focus(); window.__spike.exploreAll(900) }, o)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-minimap.png' })
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/outcrop-map.png' })
  console.log('outcrop', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('outcrop-life')) { // the rock village's people (Q286 slice C): the approach, the plateau from above, the stairs close up, the side, then the minimap mark and the world map: screenshots/outcrop-life-*.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=outcrop-life&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.setControls(false))
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__spike.advance(40))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/outcrop-life-front.png' })
  const o = (await page.evaluate(() => window.__spike.outcrops()))[0]
  const life = (await page.evaluate(() => window.__spike.outcropLife()))[0]
  console.log('outcrop-life', JSON.stringify({ nodes: life.nodes.length, people: life.people.map((q) => `${q.model.replace('chars/character-', '')} ${q.goal} ${q.clip} y=${q.y.toFixed(1)}`) }))
  const top = o.baseY + o.tiers * 2
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top, a.z); window.__spike.view(2.4, 1.0, 40) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-life-top.png' })
  const k = life.people[0] // the knight on guard, close up from above and from the plateau's far side (the low walls hide a person from a low camera)
  await page.evaluate((a) => { window.__spike.focus(a.x, a.y + 0.7, a.z); window.__spike.view(2.4, 1.0, 9) }, k)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-life-close.png' })
  const s0 = o.spots.find((q) => q.kind === 'stair')
  await page.evaluate((a) => { window.__spike.focus(a.x, a.y + 1, a.z); window.__spike.view(1.6, 0.35, 22) }, s0)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-life-stairs.png' })
  await page.evaluate(() => window.__spike.advance(25))
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top * 0.7, a.z); window.__spike.view(0.9, 0.3, 36) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/outcrop-life-side.png' })
  console.log('outcrop-life later', JSON.stringify((await page.evaluate(() => window.__spike.outcropLife()))[0].people.map((q) => `${q.goal} ${q.clip} y=${q.y.toFixed(1)}`)))
  console.log('outcrop-life', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
  const p2 = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  p2.on('pageerror', (e) => errors.push(e.message))
  await p2.addInitScript(() => { navigator.getGamepads = () => [] })
  await p2.goto(`${base}?scene=outcrop-life&auto`)
  await p2.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await p2.evaluate((a) => { window.__spike.teleport(a.x + 60, a.z, 1.57); window.__spike.focus(); window.__spike.exploreAll(900) }, o)
  await p2.waitForTimeout(2500)
  await p2.screenshot({ path: 'screenshots/outcrop-life-minimap.png' })
  await p2.keyboard.press('KeyM')
  await p2.waitForTimeout(1500)
  await p2.screenshot({ path: 'screenshots/outcrop-life-map.png' })
  console.log('outcrop-life map', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await p2.close()
}
if (names.includes('forest')) { // a forest (Q289): the approach at noon, the bounce off its edge, each kind of post close up (lookout, treehouse, ledge), the canopy from above, the minimap and the world map: screenshots/forest-*.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=forest&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.setControls(false))
  await page.waitForTimeout(3000)
  await page.screenshot({ path: 'screenshots/forest-front.png' })
  const f = (await page.evaluate(() => window.__spike.forests()))[0]
  console.log('forest', JSON.stringify({ x: f.x, z: f.z, rMax: f.rMax, posts: f.posts.map((p) => `${p.kind} y=${p.y.toFixed(1)}`) }))
  await page.evaluate(() => window.__spike.advance(7))
  await page.waitForTimeout(1500)
  console.log('forest ship after 7 s', JSON.stringify(await page.evaluate(() => ({ p: window.__spike.shipPos(), s: window.__spike.sim() }))))
  await page.screenshot({ path: 'screenshots/forest-bounce.png' })
  for (const kind of ['lookout', 'treehouse', 'ledge']) {
    const p = f.posts.find((q) => q.kind === kind)
    if (!p) { console.log('forest: no', kind); continue }
    const out = Math.atan2(Math.sin(p.face), Math.cos(p.face)) // face = atan2(dx, dz) of the way out; a camera yaw of 0 sits behind the ship: look at the post from outside with the view yaw measured from the ship's heading (the ship faces the forest)
    await page.evaluate((a) => { window.__spike.focus(a.x, a.y - 1, a.z); window.__spike.view(0, 0.25, 22) }, p)
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `screenshots/forest-post-${kind}.png` })
  }
  await page.evaluate((a) => { window.__spike.focus(a.x, 6, a.z); window.__spike.view(0.6, 0.9, 150) }, f)
  await page.waitForTimeout(3000)
  await page.screenshot({ path: 'screenshots/forest-top.png' })
  console.log('forest', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
  const p2 = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  p2.on('pageerror', (e) => errors.push(e.message))
  await p2.addInitScript(() => { navigator.getGamepads = () => [] })
  await p2.goto(`${base}?scene=forest&auto`)
  await p2.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await p2.evaluate((a) => { window.__spike.teleport(a.x + a.rMax + 40, a.z, 1.57); window.__spike.focus(); window.__spike.exploreAll(900) }, f)
  await p2.waitForTimeout(2500)
  await p2.screenshot({ path: 'screenshots/forest-minimap.png' })
  await p2.keyboard.press('KeyM')
  await p2.waitForTimeout(1500)
  await p2.screenshot({ path: 'screenshots/forest-map.png' })
  console.log('forest map', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await p2.close()
}
if (names.includes('forest-life')) { // the people on a forest's posts (Q289 slice C): parked 32 m off the edge, the first post's person close up facing the ship, then the ship teleported away and the person back on their own watch: screenshots/forest-life-*.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=forest-life&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.setControls(false))
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__spike.advance(30))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/forest-life-front.png' })
  const f = (await page.evaluate(() => window.__spike.forests()))[0]
  const life = (await page.evaluate(() => window.__spike.forestLife()))[0]
  console.log('forest-life', JSON.stringify(life.people.map((q) => `${q.kind} ${q.goal} ${q.clip} rotY=${q.rotY.toFixed(2)}`)))
  const p0 = life.people[0]
  await page.evaluate((a) => { window.__spike.focus(a.x, a.y + 0.7, a.z); window.__spike.view(0, 0.2, 9) }, p0)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: 'screenshots/forest-life-close.png' })
  await page.evaluate((a) => { window.__spike.teleport(a.x + a.rMax + 250, a.z, 1.57); window.__spike.advance(1) }, f)
  await page.waitForTimeout(1500)
  console.log('forest-life away', JSON.stringify((await page.evaluate(() => window.__spike.forestLife()))[0].people.map((q) => `${q.goal} ${q.clip} rotY=${q.rotY.toFixed(2)}`)))
  console.log('forest-life', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('lighthouse') || names.includes('lighthouse-far')) { // a lighthouse (Q268) at midnight: the tower and beam from 140 m, the light pool on the ground, the far beacon from 900 m (flaring and between flashes), the minimap and the world map: screenshots/lighthouse-*.png
  const open = async (scene) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.setControls(false))
    return page
  }
  const errors = []
  // time (s of advance) until the beam points at the ship (or away from it)
  const align = async (page, toward) => {
    for (let i = 0; i < 80; i++) {
      const r = await page.evaluate(() => { const l = window.__spike.lighthouses()[0], p = window.__spike.shipPos(); return { c: Math.cos(l.angle - Math.atan2(p.z - l.z, p.x - l.x)) } })
      if (toward ? r.c > 0.97 : r.c < -0.5) return r.c
      await page.evaluate(() => window.__spike.advance(0.1))
    }
  }
  if (names.includes('lighthouse')) {
    const page = await open('lighthouse')
    await page.evaluate(() => window.__spike.view(0, 0.12, 22))
    await page.waitForTimeout(2500)
    const l = (await page.evaluate(() => window.__spike.lighthouses()))[0]
    console.log('lighthouse', JSON.stringify({ source: l.source, x: Math.round(l.x), z: Math.round(l.z), baseY: l.baseY, lamp: l.lamp }), JSON.stringify(await page.evaluate(() => window.__spike.time())))
    await page.screenshot({ path: 'screenshots/lighthouse-near.png' })
    // beam turned to cross the view sideways
    await align(page, false)
    await page.waitForTimeout(1500)
    await page.screenshot({ path: 'screenshots/lighthouse-beam.png' })
    // the fit of the tower on its spire (or plateau), by day: two sides at 40 m
    await page.evaluate(() => window.__spike.setTime(200))
    for (const [label, yaw] of [['fit', 0.8], ['fit2', 3.9]]) {
      await page.evaluate((a) => { window.__spike.focus(a.x, a.y, a.z); window.__spike.view(a.yaw, 0.12, 42) }, { x: l.x, y: l.baseY + 6, z: l.z, yaw })
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `screenshots/lighthouse-${label}.png` })
    }
    await page.evaluate(() => window.__spike.setTime(426))
    // the pool: camera high looking down at the ground under the beam, 45 m from the tower
    await page.evaluate((a) => { window.__spike.focus(a.x, a.y, a.z); window.__spike.view(0.6, 0.9, 90) }, { x: l.x, y: l.baseY * 0.3, z: l.z })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: 'screenshots/lighthouse-pool.png' })
    await page.evaluate(() => { window.__spike.focus(); window.__spike.exploreAll(900) })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: 'screenshots/lighthouse-minimap.png' })
    await page.keyboard.press('KeyM')
    await page.waitForTimeout(1500)
    await page.screenshot({ path: 'screenshots/lighthouse-map.png' })
    console.log('lighthouse', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
  if (names.includes('lighthouse-far')) {
    const page = await open('lighthouse-far')
    await page.evaluate(() => window.__spike.view(-0.3, 0.1, 26))
    await page.waitForTimeout(2500)
    console.log('lighthouse-far align away', await align(page, false))
    await page.waitForTimeout(1500)
    await page.screenshot({ path: 'screenshots/lighthouse-far-between.png' })
    console.log('lighthouse-far align toward', await align(page, true))
    await page.waitForTimeout(1500)
    await page.screenshot({ path: 'screenshots/lighthouse-far.png' })
    console.log('lighthouse-far', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
}
if (names.includes('trails')) { // long-lasting sand trails (Q285): drive-dunes for 12 s, camera high behind the ship looking down the track (the dark furrow must line up with the stern wake ribbon), then a forward time scrub of half a day: screenshots/trails-{fresh,held,half,gone}.png
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=drive-dunes&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => { window.__spike.advance(12); window.__spike.setMinimap('off'); window.__spike.view(0, 0.9, 40) })
  await page.keyboard.press('KeyC') // hide the controls panel
  await page.waitForTimeout(3000)
  console.log('trails', JSON.stringify(await page.evaluate(() => { const t = window.__spike.trails(); const p = window.__spike.shipPos(); return { chunks: t.chunks, behind: t.at(p.x, p.z - 12), sim: window.__spike.sim().heading } })))
  await page.screenshot({ path: 'screenshots/trails-fresh.png' })
  await page.evaluate(() => { const p = window.__spike.shipPos(); window.__spike.focus(p.x, p.y, p.z + 40); window.__spike.view(0, 1.1, 45) }) // hold the camera on a stretch of the furrow behind the ship (the ship drives on)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'screenshots/trails-held.png' })
  await page.evaluate(() => window.__spike.scrubTrails(720)) // half of trailLife (1440 s)
  await page.waitForTimeout(10000) // the refresh re-uploads the aged chunk (trailRefresh 8 s)
  await page.screenshot({ path: 'screenshots/trails-half.png' })
  await page.evaluate(() => window.__spike.scrubTrails(800))
  await page.waitForTimeout(10000)
  await page.screenshot({ path: 'screenshots/trails-gone.png' })
  console.log('trails', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('beds')) { // the beds (Q291) in village-night (midnight): the village from outside (roofs on), a house from above and from the side (the roof is never hidden, Q291), a floor mat by the camp fire, and a close-up of a sleeper: screenshots/beds-*.png. BEDS_VIEW=yaw,pitch,dist overrides the close views (files beds-x.png)
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  if (process.env.SHOT_DEBUG) page.on('console', (m) => console.log('  console:', m.text()))
  await page.goto(`${base}?scene=village-night&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => { window.__spike.advance(2); window.__spike.setControls(false) })
  const b = await page.evaluate(() => window.__spike.beds())
  console.log('beds', JSON.stringify({ n: b.beds.length, lying: b.lying }))
  const house = b.beds.find((q) => q.house >= 0), mat = b.beds.find((q) => q.house < 0)
  const shots = [['outside', { x: house.x, y: 0, z: house.z }, [Math.PI, 0.4, 60]], ['house-high', house, [0.3, 1.1, 7]], ['house-side', house, [0.8, 0.5, 5.5]], ...(mat ? [['mat', mat, [0.5, 0.45, 5]]] : [])]
  for (const [label, f, v0] of shots) {
    const v = process.env.BEDS_VIEW && label !== 'outside' ? process.env.BEDS_VIEW.split(',').map(Number) : v0
    await page.evaluate(([f, v]) => { window.__spike.focus(f.x, f.y + 0.6, f.z); window.__spike.view(...v) }, [f, v])
    await page.waitForTimeout(2500)
    console.log(label, 'characters', await page.evaluate(() => window.__spike.characters()))
    await page.screenshot({ path: process.env.BEDS_VIEW ? `screenshots/beds-x-${label}.png` : `screenshots/beds-${label}.png` })
  }
  console.log('beds', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('garden')) { // the garden (Q292) in the garden scene (10:00): the village from outside, the plot from above, from the side at its crop stages (growth set by hand: 0..4 per cell), and villagers at work (a tender, a picker, a carrier): screenshots/garden-*.png. GARDEN_VIEW=yaw,pitch,dist overrides the close views (files garden-x-*.png; GARDEN_ONLY=<label> takes just that one)
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  if (process.env.SHOT_DEBUG) page.on('console', (m) => console.log('  console:', m.text()))
  await page.goto(`${base}?scene=garden&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => { window.__spike.advance(1); window.__spike.setControls(false) })
  const g = await page.evaluate(() => window.__spike.garden())
  if (!g) { console.log('garden: this village has none'); process.exit(1) }
  console.log('garden', JSON.stringify({ cells: g.cells.length, growth: g.growth, goals: g.goals }))
  const shot = async (label, f, v0, setup) => {
    if (process.env.GARDEN_ONLY && process.env.GARDEN_ONLY !== label) return
    if (setup) await page.evaluate(setup.fn, setup.arg)
    const v = process.env.GARDEN_VIEW && label !== 'outside' ? process.env.GARDEN_VIEW.split(',').map(Number) : v0
    await page.evaluate(([f, v]) => { window.__spike.focus(f.x, f.y + 0.4, f.z); window.__spike.view(...v) }, [f, v])
    await page.waitForTimeout(2500)
    console.log(label, 'characters', await page.evaluate(() => window.__spike.characters()), JSON.stringify((await page.evaluate(() => window.__spike.garden())).goals))
    await page.screenshot({ path: process.env.GARDEN_VIEW ? `screenshots/garden-x-${label}.png` : `screenshots/garden-${label}.png` })
  }
  await shot('outside', { x: g.x, y: 0, z: g.z }, [Math.PI, 0.45, 60])
  await shot('top', g, [0.3, 1.2, 6], { fn: (gr) => window.__spike.gardenSet(gr), arg: [0, 1, 2, 3, 4, 2.5] })
  await shot('side', g, [0.9, 0.35, 5.5])
  await shot('stages', g, [-0.6, 0.55, 4], { fn: (gr) => window.__spike.gardenSet(gr), arg: [4, 4, 3, 1, 2, 4] })
  // A carrier: every cell ripe, step the village until somebody carries a crop (or a crate), then look at her
  await page.evaluate(() => window.__spike.gardenSet([4, 4, 4, 4, 4, 4]))
  let who
  for (let k = 0; k < 120 && !who; k++) {
    await page.evaluate(() => window.__spike.advance(1))
    who = (await page.evaluate(() => window.__spike.garden())).people.find((q) => q.carry && q.clip === 'walk')
  }
  if (who) { // a few steps on, so she is out in the open on her way to the cargo spot
    const idx = (await page.evaluate(() => window.__spike.garden())).people.findIndex((q) => q.carry && q.clip === 'walk')
    await page.evaluate(() => window.__spike.advance(3))
    who = (await page.evaluate(() => window.__spike.garden())).people[idx]
  }
  console.log('carrier', JSON.stringify(who))
  if (who) await shot('carry', who, [0.5, 0.3, 2.2])
  console.log('garden', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
for (const name of list) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: process.env.SHOT_SCALE ? Number(process.env.SHOT_SCALE) : 1 }) // SHOT_SCALE=2: a sharper picture for crops
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  if (process.env.SHOT_DEBUG) page.on('console', (m) => console.log('  console:', m.text()))
  await page.addInitScript(() => { navigator.getGamepads = () => [] }) // the headless browser reports a phantom pad
  await page.goto(`${base}?scene=${name}&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate((s) => window.__spike.advance(s), process.env.SHOT_ADV ? Number(process.env.SHOT_ADV) : SECONDS[name] ?? 6)
  const view = process.env.SHOT_VIEW ? process.env.SHOT_VIEW.split(',').map(Number) : VIEWS[name] // SHOT_VIEW=yaw,pitch,dist overrides the default view (with SHOT_OUT=<file>: save there instead)
  if (CLEAN.has(name) || process.env.SHOT_CLEAN) await page.evaluate(() => window.__spike.setControls(false)) // the controls panel would cover the fleet
  if (process.env.SHOT_FOCUS) await page.evaluate((f) => window.__spike.focus(...f), process.env.SHOT_FOCUS.split(',').map(Number)) // SHOT_FOCUS=x,y,z: the camera orbits that world point (get closer than the 30 m of the ship)
  if (process.env.SHOT_TOD) await page.evaluate((t) => window.__spike.setTime(t), Number(process.env.SHOT_TOD)) // SHOT_TOD=<seconds into the day>: set the clock (after the script ran)
  if (view) await page.evaluate((v) => window.__spike.view(...v), view)
  if (process.env.SHOT_COLLISION) await page.evaluate(() => window.__spike.debugView(true)) // SHOT_COLLISION=1: draw the collision circles (the L1 debug view)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: process.env.SHOT_OUT ?? `screenshots/scenes/${name}.png` })
  const chars = await page.evaluate(() => window.__spike.characters())
  console.log(name, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok', `characters drawn: ${chars}`)
  await page.close()
}
await browser.close()
await server.close()

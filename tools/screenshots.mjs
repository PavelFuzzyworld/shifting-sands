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
const VIEWS = { 'village-home': [Math.PI, 0.5, 70], 'night-village': [Math.PI, 0.35, 60], 'island-mesa': [-0.35, 0.2, 28], 'trade-ship': [2.6, 0.25, 30] }
// Scenes that should not run on before the picture (seconds of script to fast-forward; default 6).
const SECONDS = { 'village-home': 0, rim: 14, rocks: 4, 'green-props': 4, 'palm-grove': 12, 'island-green': 3, 'island-rock': 3, 'island-wooded': 3, 'island-spires': 3, 'island-mesa': 9, 'trade-ship': 12, 'trade-ship-blocked': 17 }
// Scenes shot without the controls panel.
const CLEAN = new Set(['fleet-harbor', 'liner-anchorage', 'skiffs', 'ghost-ship', 'night-fleet', 'crew-harbor'])
const list = names.length ? names.filter((n) => n !== 'minimap' && n !== 'mesa' && n !== 'crews' && n !== 'sink' && n !== 'rescue' && n !== 'trails' && n !== 'rift') : all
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

// Screenshots of every test scene (PLAN §9) into screenshots/scenes/<name>.png: the scene is staged with ?scene=<name>&auto,
// its script is fast-forwarded (no rendering) to a few seconds in, and the frame is captured. Needs CHROME_PATH like tools/spike.mjs.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/screenshots.mjs [scene-name ...]
// Env for a close-up of one scene: SHOT_ADV=<seconds of script>, SHOT_VIEW=<yaw,pitch,dist>, SHOT_OUT=<file>, SHOT_COLLISION=1 (draw the collision circles) (otherwise screenshots/scenes/<name>.png is written).
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const names = process.argv.slice(2)
const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:5197${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
mkdirSync('screenshots/scenes', { recursive: true })
// Every scene in src/sim/testScenes.ts, unless names are given on the command line.
const all = [...readFileSync('src/sim/testScenes.ts', 'utf8').matchAll(/^\s*\{ name: '([\w-]+)'/gm)].map((m) => m[1])
// Scenes whose default view (behind the ship) shows nothing of interest: [yaw round from behind the ship (rad), pitch, distance (m)].
const VIEWS = { 'village-home': [Math.PI, 0.5, 70], 'night-village': [Math.PI, 0.35, 60], 'island-mesa': [-0.35, 0.2, 28], 'trade-ship': [2.6, 0.25, 30] }
// Scenes that should not run on before the picture (seconds of script to fast-forward; default 6).
const SECONDS = { 'village-home': 0, rim: 14, rocks: 4, 'green-props': 4, 'palm-grove': 12, 'island-green': 3, 'island-rock': 3, 'island-wooded': 3, 'island-spires': 3, 'island-mesa': 9, 'trade-ship': 12, 'trade-ship-blocked': 17 }
const list = names.length ? names.filter((n) => n !== 'minimap' && n !== 'mesa') : all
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
for (const name of list) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  if (process.env.SHOT_DEBUG) page.on('console', (m) => console.log('  console:', m.text()))
  await page.addInitScript(() => { navigator.getGamepads = () => [] }) // the headless browser reports a phantom pad
  await page.goto(`${base}?scene=${name}&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate((s) => window.__spike.advance(s), process.env.SHOT_ADV ? Number(process.env.SHOT_ADV) : SECONDS[name] ?? 6)
  const view = process.env.SHOT_VIEW ? process.env.SHOT_VIEW.split(',').map(Number) : VIEWS[name] // SHOT_VIEW=yaw,pitch,dist overrides the default view (with SHOT_OUT=<file>: save there instead)
  if (view) await page.evaluate((v) => window.__spike.view(...v), view)
  if (process.env.SHOT_COLLISION) await page.evaluate(() => window.__spike.debugView(true)) // SHOT_COLLISION=1: draw the collision circles (the L1 debug view)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: process.env.SHOT_OUT ?? `screenshots/scenes/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
await browser.close()
await server.close()

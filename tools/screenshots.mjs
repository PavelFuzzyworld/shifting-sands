// Screenshots of every test scene (PLAN §9) into screenshots/scenes/<name>.png: the scene is staged with ?scene=<name>&auto,
// its script is fast-forwarded (no rendering) to a few seconds in, and the frame is captured. Needs CHROME_PATH like tools/spike.mjs.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/screenshots.mjs [scene-name ...]
// Env for a close-up of one scene: SHOT_ADV=<seconds of script>, SHOT_VIEW=<yaw,pitch,dist>, SHOT_OUT=<file>, SHOT_SCALE=2 (device scale), SHOT_FOCUS=x,y,z (orbit a world point), SHOT_COLLISION=1 (draw the collision circles), SHOT_TOD=<seconds into the day>, SHOT_CLEAN=1 (hide the controls panel) (otherwise screenshots/scenes/<name>.png is written).
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const names = process.argv.slice(2)
const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}` // the port vite really got: 5197 is taken by a concurrent run, vite then moves on, and the old fixed URL pointed at the OTHER run's server (which dies when that run ends)
// Q673 (Pavel 2026-11-24): on macOS the WebGL runs on the Mac's GPU (ANGLE over Metal): SwiftShader (software WebGL) took ~8 cores. SHOT_GL=swiftshader forces software rendering (the default off macOS, e.g. CI without a GPU).
const gl = process.env.SHOT_GL ?? (process.platform === 'darwin' ? 'metal' : 'swiftshader')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', `--use-angle=${gl}`, ...(gl === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : []), '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
// Q682: the body font (Fraunces) and the title font (Special Elite) load as web fonts: before any picture, wait until both are in (canvas text does not wait for them), then a moment for the next frame to re-measure.
{
  const newPage0 = browser.newPage.bind(browser)
  browser.newPage = async (...a) => {
    const page = await newPage0(...a), shot = page.screenshot.bind(page)
    page.screenshot = async (o) => {
      await page.waitForFunction(() => ['Special Elite', 'Fraunces'].every((n) => [...document.fonts].some((f) => f.family.replaceAll('"', '') === n && f.status === 'loaded')), null, { timeout: 15000 }).then(() => page.waitForTimeout(250)).catch(() => {})
      return shot(o)
    }
    return page
  }
}
if (!names.includes('intro')) { // Q475: a new world starts docked with the mayor's intro: every other group expects to land in play, so its pages carry ?nointro
  const newPage = browser.newPage.bind(browser)
  browser.newPage = async (...a) => { const page = await newPage(...a), goto = page.goto.bind(page); page.goto = (url, o) => goto(typeof url === 'string' && url.startsWith(base) ? `${url}${url.includes('?') ? '&' : '?'}nointro` : url, o); return page }
}
mkdirSync('screenshots/scenes', { recursive: true })
// Every scene in src/sim/testScenes.ts, unless names are given on the command line.
const all = [...readFileSync('src/sim/testScenes.ts', 'utf8').matchAll(/^\s*\{ name: '([\w-]+)'/gm)].map((m) => m[1])
// Scenes whose default view (behind the ship) shows nothing of interest: [yaw round from behind the ship (rad), pitch, distance (m)].
const VIEWS = { 'village-home': [Math.PI, 0.5, 70], 'night-village': [Math.PI, 0.35, 60], 'village-night': [Math.PI, 0.4, 45], 'island-mesa': [-0.35, 0.2, 28], 'trade-ship': [2.6, 0.25, 30], 'village-docks': [2.2, 0.45, 75] }
// Scenes that should not run on before the picture (seconds of script to fast-forward; default 6).
const SECONDS = { 'village-home': 0, rim: 14, rocks: 4, 'green-props': 4, 'palm-grove': 12, 'island-green': 3, 'island-rock': 3, 'island-wooded': 3, 'island-spires': 3, 'island-mesa': 9, 'trade-ship': 12, 'village-docks': 40, 'trade-ship-blocked': 17, herd: 4, hunt: 24, 'cat-fight': 7, sandfish: 8, 'train-runner': 12, 'train-obstacle': 6, 'train-bump': 9, 'train-night': 12 }
// Scenes shot without the controls panel.
const CLEAN = new Set(['fleet-harbor', 'liner-anchorage', 'skiffs', 'ghost-ship', 'night-fleet', 'crew-harbor'])
const list = names.length ? names.filter((n) => n !== 'harold' && n !== 'minimap' && n !== 'battle-crew' && n !== 'title' && n !== 'title-ride' && n !== 'title-resume' && n !== 'fast-travel' && n !== 'legend' && n !== 'arrival' && n !== 'pirates' && n !== 'pirates-cine' && n !== 'intro' && n !== 'sailboat' && n !== 'mesa' && n !== 'crews' && n !== 'sink' && n !== 'rescue' && n !== 'trails' && n !== 'rift' && n !== 'outcrop' && n !== 'marina' && n !== 'marina-dock' && n !== 'marina-folk' && n !== 'marina-skiff' && n !== 'photo-requests' && n !== 'races' && n !== 'races-overview' && n !== 'race-slice2' && n !== 'races-finish' && n !== 'outcrop-life' && n !== 'forest' && n !== 'forest-life' && n !== 'lighthouse' && n !== 'lighthouse-far' && n !== 'lighthouse-far-dust' && n !== 'homecoming' && n !== 'homecoming-whole' && n !== 'dock' && n !== 'talk' && n !== 'talk-choices' && n !== 'train-ride' && n !== 'train-look' && n !== 'dial' && n !== 'timber' && n !== 'train-dock' && n !== 'train-catch' && n !== 'dock-cannot' && n !== 'menu-ui' && n !== 'top-row' && n !== 'menu-pause' && n !== 'now-playing' && n !== 'pause-tabs' && n !== 'menu-scroll' && n !== 'menu-controls' && n !== 'pause-device' && n !== 'book' && n !== 'book-scroll' && n !== 'book-crew' && n !== 'book-skills' && n !== 'book-mates' && n !== 'inn-hire' && n !== 'store' && n !== 'spyglass-photo' && n !== 'spyglass-night' && n !== 'spyglass' && n !== 'hud' && n !== 'beds' && n !== 'garden' && n !== 'animals' && n !== 'trains' && n !== 'runner-behind' && !n.startsWith('waypoint')) : all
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
      await page.screenshot({ path: shotPath(`screenshots/minimap-${label}-${mode}.png`) })
      console.log('minimap', label, mode, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
      await page.close()
    }
  }
}
if (names.includes('title')) { // the main menu (Q373): desktop and touch (800x330), as a new player (no save), a returning player (a save exists) and one who finished the story (?story=done). Writes screenshots/title-<desktop|touch>-<new|returning|done>.png only.
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    for (const who of ['new', 'returning', 'done']) {
      const page = await browser.newPage({ viewport }) // (a new context: empty localStorage)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => { navigator.getGamepads = () => [] })
      if (who !== 'new') { // a save: play once without the menu (?notitle), let the page write it (pagehide), then open the menu
        await page.goto(`${base}?notitle${query}`)
        await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
        await page.waitForTimeout(1000)
        await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      }
      await page.goto(`${base}?title${who === 'done' ? '&story=done' : ''}${query}`)
      await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
      await page.waitForTimeout(2500)
      const st = await page.evaluate(() => window.__spike.title())
      await page.screenshot({ path: shotPath(`screenshots/title-${label}-${who}.png`) })
      console.log('title', label, who, JSON.stringify({ up: st.up, rows: st.rows, returning: st.returning }), errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
      await page.close()
    }
  }
}
if (names.includes('title-ride')) { // Q640: the main menu's Ride a train row (a returning player who has seen both trains): desktop (focus on it, then the other train) and touch (800x330), then choosing it: the boat must end up riding the chosen train. Writes screenshots/title-ride-<desktop-a|desktop-b|touch>.png only (not in the default list).
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport, hasTouch: label === 'touch' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?notitle${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(1000)
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    await page.goto(`${base}?title${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(2000)
    const none = await page.evaluate(() => window.__spike.title().rows)
    await page.evaluate(() => window.__spike.markTrainsSeen([0, 1]))
    await page.waitForTimeout(500)
    if (label === 'desktop') { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300) }
    await page.screenshot({ path: shotPath(`screenshots/title-ride-${label === 'desktop' ? 'desktop-a' : 'touch'}.png`) })
    if (label === 'desktop') { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300); await page.screenshot({ path: shotPath('screenshots/title-ride-desktop-b.png') }) }
    let tapped = ''
    if (label === 'touch') { // Q640 review: a tap on the Ride row's right arrow (800x330: the row's arrow stands at about 613, 152) steps the train and does NOT ride
      const before = await page.evaluate(() => window.__spike.title().ride.train)
      const cdp = await page.context().newCDPSession(page), pt = [{ x: 613, y: 152 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await page.waitForTimeout(400); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(500) // (held over a few frames: the page samples the finger per frame)
      const mid = await page.evaluate(() => window.__spike.title())
      tapped = JSON.stringify({ before, after: mid.ride.train, stillUp: mid.up, changed: mid.ride.train !== before && mid.up })
    }
    const st = await page.evaluate(() => window.__spike.title())
    const ok = await page.evaluate((t) => window.__spike.titleChoose('ride', t), st.ride ? st.ride.train : 0)
    await page.waitForTimeout(1500)
    const after = await page.evaluate(() => window.__spike.title())
    console.log('title-ride', label, JSON.stringify({ rowsBefore: none, rows: st.rows, ride: st.ride, chosen: ok, riding: after.riding, up: after.up, arrowTap: tapped }), errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
}
if (names.includes('title-resume')) { // Q651: the main menu's Resume row: a returning player who has found every village: "Resume from last location", then (Right) a village, then choosing it: the boat must start DOCKED there. Desktop and touch (800x330). Writes screenshots/title-resume-<desktop-a|desktop-b|desktop-docked|touch>.png only (not in the default list)
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport, hasTouch: label === 'touch' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?notitle${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(1000)
    await page.evaluate(() => { window.__spike.exploreAll(500); window.dispatchEvent(new Event('pagehide')) })
    await page.goto(`${base}?title${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(2000)
    const a = await page.evaluate(() => window.__spike.titleResume())
    await page.screenshot({ path: shotPath(`screenshots/title-resume-${label === 'desktop' ? 'desktop-a' : 'touch'}.png`) })
    if (label === 'desktop') { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300); await page.screenshot({ path: shotPath('screenshots/title-resume-desktop-b.png') }) }
    const b = await page.evaluate(() => window.__spike.titleResume())
    const place = b.vi ?? a.places[0]
    const ok = await page.evaluate((vi) => window.__spike.titleChoose('resume', undefined, vi), place)
    await page.waitForTimeout(2000)
    const d = await page.evaluate(() => ({ dock: window.__spike.dock(), up: window.__spike.title().up }))
    if (label === 'desktop') await page.screenshot({ path: shotPath('screenshots/title-resume-desktop-docked.png') })
    console.log('title-resume', label, JSON.stringify({ first: a.name, places: a.places, after: b.name, chosen: ok, place, phase: d.dock.phase, vi: d.dock.vi, up: d.up, docked: d.dock.phase === 'docked' && d.dock.vi === place }), errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
}
if (names.includes('fast-travel')) { // Q655: fast travel to villages with docks, from the pause menu's Travel row, the Logbook's Villages tab and the world map's hold; desktop (keys) and touch (800x330, the mouse is the finger). Writes screenshots/fast-travel-<desktop|touch>-<pause|pause-b|book|map|arrived|book-here>.png only (not in the default list)
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport, hasTouch: label === 'touch' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?notitle${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(1500)
    await page.evaluate(() => { window.__spike.exploreAll(500); window.__spike.perfectDocks() }) // (every village found, every dock built)
    await page.waitForTimeout(2500)
    const info = await page.evaluate(() => window.__spike.travel())
    const out = { places: info.places, here: info.here }
    const shot = (n) => page.screenshot({ path: shotPath(`screenshots/fast-travel-${label}-${n}.png`) })
    // 1. the pause menu's Travel row
    await page.evaluate(() => window.__spike.setPaused(true))
    await page.waitForTimeout(400)
    const ms = await page.evaluate(() => { const m = window.__spike.menuState(); window.__spike.setMenu(m.rows.indexOf('travel')); return window.__spike.menuState() })
    await page.waitForTimeout(400)
    await shot('pause')
    if (label === 'desktop') { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400); await shot('pause-b') }
    out.pauseRows = ms.rows
    out.choice = (await page.evaluate(() => window.__spike.travel())).choice
    await page.evaluate(() => window.__spike.setPaused(false))
    // 2. the Logbook's Villages tab, a hold half done
    await page.waitForTimeout(300)
    await page.evaluate(() => window.__spike.openBookTab(window.__spike.quests().tabs.indexOf('villages')))
    await page.waitForTimeout(500)
    const first = info.places[0]
    if (label === 'desktop') { await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp') } // (focus a village row)
    await page.waitForTimeout(300)
    if (label === 'desktop') { await page.keyboard.down('Enter'); await page.waitForFunction(() => window.__spike.bookHold() > 0.4, null, { timeout: 20000 }).catch(() => {}); await shot('book'); await page.keyboard.up('Enter') }
    else await shot('book')
    await page.evaluate(() => window.__spike.closeBook())
    // 3. the map: the cursor on a village, the hold part done, then travel
    const target = info.places[info.places.length - 1]
    await page.evaluate(() => window.__spike.setPaused(false))
    await page.evaluate(() => window.__spike.showMap())
    await page.waitForTimeout(600)
    const sp = await page.evaluate((v) => window.__spike.mapScreen(v), target)
    await page.evaluate((p) => window.__spike.setCursor(p.wx, p.wz), sp)
    await page.waitForTimeout(500)
    if (label === 'desktop') await page.keyboard.down('Enter')
    else { const sp2 = await page.evaluate((v) => window.__spike.mapScreen(v), target); await page.mouse.move(sp2.x, sp2.y); await page.mouse.down() }
    await page.waitForFunction(() => (window.__spike.travel().hold?.share ?? 0) > 0.4, null, { timeout: 20000 }).catch(() => {})
    out.hold = (await page.evaluate(() => window.__spike.travel())).hold
    await shot('map')
    await page.waitForFunction(() => !window.__spike.travel().ui.map, null, { timeout: 20000 }).catch(() => {})
    if (label === 'desktop') await page.keyboard.up('Enter'); else await page.mouse.up()
    await page.waitForTimeout(2500)
    const after = await page.evaluate(() => ({ t: window.__spike.travel(), d: window.__spike.dock() }))
    await shot('arrived')
    await page.evaluate(() => window.__spike.openBookTab(window.__spike.quests().tabs.indexOf('villages'))) // (docked there: its row is greyed, 'you are here')
    await page.waitForTimeout(600)
    await shot('book-here')
    await page.evaluate(() => window.__spike.closeBook())
    out.after = { ui: after.t.ui, here: after.t.here, target, phase: after.d.phase, vi: after.d.vi, docked: after.d.phase === 'docked' && after.d.vi === target }
    console.log('fast-travel', label, JSON.stringify(out), errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
}
if (names.includes('legend')) { // the map legend (Q299): the world map with the legend on its marks and ground pages, desktop and touch (800x330). Writes screenshots/legend-<desktop|touch>-<marks|marks-2|ground>.png only (not in the default list).
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    for (const pg of label === 'touch' ? ['marks', 'marks-2', 'ground'] : ['marks', 'ground']) { // (marks-2: the second part of the marks page, split on a phone; Q370)
      const page = await browser.newPage({ viewport })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => { navigator.getGamepads = () => [] })
      await page.goto(`${base}?x=1${query}`)
      await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
      await page.evaluate((p) => { window.__spike.exploreAll(500); window.__spike.showMap(); window.__spike.setLegend(p.split('-')[0], p.includes('-') ? Number(p.split('-')[1]) - 1 : 0) }, pg)
      await page.waitForTimeout(2500)
      await page.screenshot({ path: shotPath(`screenshots/legend-${label}-${pg}.png`) })
      console.log('legend', label, pg, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
      await page.close()
    }
  }
}
if (names.includes('intro')) { // Q475: a NEW GAME (an empty browser): docked at the home village in the sailboat with the mayor's intro conversation (typing; a reload before the reply plays it again), then the reply opens the village dial; a reload after that does not replay it. Desktop (keyboard), pad (PlayStation glyphs) and touch 800x330 (taps). Writes screenshots/intro-<talk|reload|dial|after>-<desktop|pad|touch>.png and intro-scene-<desktop|touch>.png (the new-game scene).
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['pad', { width: 1280, height: 720 }, '&pad=playstation'], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 }) // (a new context: empty localStorage = a brand-new player)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    const talk = () => page.evaluate(() => window.__spike.talk())
    const confirm = async () => { if (label === 'touch') await page.mouse.click(viewport.width / 2, viewport.height * 0.7); else await page.keyboard.press('Enter'); await page.waitForTimeout(350) }
    await page.goto(`${base}?x=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForFunction(() => { const t = window.__spike.talk(); return t && t.shown >= 20 }, null, { timeout: 60000 })
    console.log('intro talk', label, JSON.stringify(await talk()), JSON.stringify(await page.evaluate(() => ({ ...window.__spike.vessel(), dock: window.__spike.dock().phase }))))
    await page.screenshot({ path: shotPath(`screenshots/intro-talk-${label}.png`) })
    await page.evaluate(() => window.__spike.advance(30)); await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    await page.goto(`${base}?x=1${query}`) // a reload before the reply: the intro plays again from its first line
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForFunction(() => window.__spike.talk()?.line === 0, null, { timeout: 60000 })
    console.log('intro reload', label, JSON.stringify(await talk()))
    await page.screenshot({ path: shotPath(`screenshots/intro-reload-${label}.png`) })
    for (let i = 0; i < 30 && (await talk())?.phase !== 'choose'; i++) await confirm()
    await confirm() // the reply
    await page.waitForTimeout(1500)
    console.log('intro reply', label, JSON.stringify(await talk()), JSON.stringify(await page.evaluate(() => window.__spike.visit())))
    await page.screenshot({ path: shotPath(`screenshots/intro-dial-${label}.png`) })
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    await page.goto(`${base}?x=1${query}`) // after the reply: no intro
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(1500)
    console.log('intro after reload', label, JSON.stringify(await talk()), JSON.stringify(await page.evaluate(() => window.__spike.vessel().vessel)))
    await page.screenshot({ path: shotPath(`screenshots/intro-after-${label}.png`) })
    await page.close()
  }
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=new-game${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForFunction(() => { const t = window.__spike.talk(); return t && t.shown >= 20 }, null, { timeout: 60000 })
    await page.screenshot({ path: shotPath(`screenshots/intro-scene-${label}.png`) })
    await page.close()
  }
  console.log('intro', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('sailboat')) { // Q403: the sailboat (the vessel taken at the home village): sailing by day, at night (its stern lantern), at the home dock (the menu's rows), loaded with four travellers (cargo close-ups, from astern and above) and with the collision circles + spots drawn. Desktop and touch (800x330). Writes screenshots/sailboat-<day|night|dock|pickup|cargo|cargo-top|circles>-<desktop|touch>.png only (dock = three travellers stepped off at the home dock, pickup = taken aboard again).
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport }) // (a new context: empty localStorage)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?x=1&vessel=sailboat${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => { window.__spike.setTime(180); window.__spike.advance(0.5); window.__spike.setSpeed(8) })
    await page.waitForTimeout(2500)
    console.log('sailboat day', label, JSON.stringify(await page.evaluate(() => { const v = window.__spike.vessel(); return { vessel: v.vessel, sailboat: v.sailboat, speed: Math.hypot(window.__spike.sim().vx, window.__spike.sim().vz) } })))
    await page.screenshot({ path: shotPath(`screenshots/sailboat-day-${label}.png`) })
    await page.evaluate(() => { window.__spike.setTime(430); window.__spike.setLanterns('on'); window.__spike.advance(0.5) })
    await page.waitForTimeout(2000)
    await page.screenshot({ path: shotPath(`screenshots/sailboat-night-${label}.png`) })
    await page.evaluate(() => { window.__spike.setTime(180); window.__spike.setLanterns('auto'); window.__spike.setSpeed(0); window.__spike.setRescued(4); window.__spike.advance(0.5); window.__spike.view(Math.PI - 0.5, 0.3, 11) })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: shotPath(`screenshots/sailboat-cargo-${label}.png`) })
    await page.evaluate(() => window.__spike.view(Math.PI, 1.1, 11))
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath(`screenshots/sailboat-cargo-top-${label}.png`) })
    await page.evaluate(() => { window.__spike.debugView(true); window.__spike.view(Math.PI, 1.3, 14) })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath(`screenshots/sailboat-circles-${label}.png`) })
    await page.evaluate(() => { window.__spike.debugView(false); window.__spike.setRescued(3); window.__spike.view(0, 0.4, 26) }) // (three travellers aboard: at the home dock they step off, Q403)
    const sp = await page.evaluate(() => window.__spike.dockSpots().find((d) => d.vi === 0))
    await page.evaluate((d) => { window.__spike.teleport(d.x, d.z, d.heading); window.__spike.advance(1) }, sp)
    await page.evaluate(() => window.__spike.dockNow())
    for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { window.__spike.advance(0.5); return window.__spike.dock().phase === 'docked' })) break }
    await page.waitForTimeout(3000)
    for (let i = 0; i < 8 && await page.evaluate(() => window.__spike.talk() !== null); i++) { await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) } // (Q470, Q549, Q550: the step-off message, then the welcome: end them all so the dial is shot)
    console.log('sailboat docked', label, JSON.stringify(await page.evaluate(() => ({ phase: window.__spike.dock().phase, choices: window.__spike.visit().choices }))))
    await page.screenshot({ path: shotPath(`screenshots/sailboat-dock-${label}.png`) }) // (the dial: the travellers stepped off, the Take travellers aboard row)
    console.log('sailboat stepped off', label, JSON.stringify(await page.evaluate(() => ({ choices: window.__spike.visit().choices.map((r) => r.id), aboard: window.__spike.stranded().rescued, waiting: window.__spike.scatter?.() }))))
    await page.evaluate(() => window.__spike.dockRow('pickUp'))
    await page.waitForTimeout(1200)
    await page.screenshot({ path: shotPath(`screenshots/sailboat-pickup-${label}.png`) })
    console.log('sailboat picked up', label, JSON.stringify(await page.evaluate(() => ({ aboard: window.__spike.stranded().rescued }))))
    console.log('sailboat', label, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
}
// Q497: the battle screenshots (the targeting panel, a ball in flight, the fire countdown, the outcome; desktop and touch 800x330 / 667x375 / 844x390) are tools/q497-shots.mjs; the turn-based Standoff's set is gone.
const CINE_ONLY = names.includes('pirates-cine') && !names.includes('pirates') // Q395: `pirates-cine` plays only the outcome scenes (the loot, the loss, a sinking, a draw)
if (names.includes('pirates') || CINE_ONLY) { // Q376 slice 2, pirates in the world: the sight rule on the minimap, the warning on the world map, the loot choice, a loss and the wake. Writes screenshots/pirates-*.png only.
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const open = async (q) => {
      const page = await browser.newPage({ viewport })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
      await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
      await page.goto(`${base}?${q}${query}`)
      await page.waitForFunction(() => window.__spike && window.__spike.pirates, null, { timeout: 60000 })
      await page.waitForTimeout(1200)
      return { page, errors }
    }
    const pst = (page) => page.evaluate(() => { const p = window.__spike.pirates(); return { ships: p.ships.map((q) => ({ id: q.id, state: q.state, x: q.x, z: q.z, seenT: q.seenT, sighted: q.sighted, fights: q.fights, cargo: q.cargo })), marks: p.marks.length, warned: p.warned, hull: p.hull, fight: p.fight, aim: p.aim, aimNow: p.aimNow, blackout: p.blackout, interact: p.interact, timber: p.timber } })
    const waitFor = async (page, fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return true; await page.waitForTimeout(150) } return false }
    if (!CINE_ONLY) {
    { // the sight rule: hidden behind the ground it is not on the minimap; once in sight its mark shows, and it fades after it is lost
      const { page, errors } = await open('scene=pirate-sight')
      const p0 = await page.evaluate(() => window.__spike.pirates().ships[0])
      const me = await page.evaluate(() => { const s = window.__spike.sim(); return { x: s.x, z: s.z } })
      console.log('sight start', label, JSON.stringify({ pirate: p0, me, marks: (await pst(page)).marks, canSee: await page.evaluate(([x, z]) => window.__spike.sightCheck(x, z), [p0.x, p0.z]) }))
      await page.screenshot({ path: shotPath(`screenshots/pirates-hidden-${label}.png`) })
      const dx = p0.x - me.x, dz = p0.z - me.z, d = Math.hypot(dx, dz), k = Math.max(0, d - 70) / d
      await page.evaluate(([x, z, h]) => window.__spike.teleport(x, z, h, false), [me.x + dx * k, me.z + dz * k, Math.atan2(-dx, -dz)])
      await page.waitForTimeout(900)
      console.log('sight seen', label, JSON.stringify(await pst(page)))
      await page.screenshot({ path: shotPath(`screenshots/pirates-seen-${label}.png`) })
      await page.evaluate(([x, z, h]) => window.__spike.teleport(x, z, h, false), [p0.x - dx / d * 285, p0.z - dz / d * 285, Math.atan2(-dx, -dz)]) // (out of sight, still inside the minimap's 300 m)
      await page.waitForTimeout(400)
      await page.evaluate(() => window.__spike.advance(3))
      await page.waitForTimeout(500)
      console.log('sight fading', label, JSON.stringify(await page.evaluate(() => window.__spike.pirates().marks)))
      await page.screenshot({ path: shotPath(`screenshots/pirates-fading-${label}.png`) })
      await page.evaluate(() => window.__spike.exploreAll(500))
      await page.evaluate(() => window.__spike.showMap())
      await page.waitForTimeout(1500)
      console.log('map', label, JSON.stringify((await pst(page)).warned))
      await page.screenshot({ path: shotPath(`screenshots/pirates-map-${label}.png`) })
      console.log('pirates sight', label, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
      await page.close()
    }
    }
    for (const kind of ['sunk', 'drawn']) { // Q395: a win by sinking and a draw (the scene played by the hook: the same beats)
      const { page, errors } = await open('vessel=ship&notitle')
      await page.evaluate((k) => window.__spike.playOutcome(k), kind)
      await page.waitForFunction(() => { const o = window.__spike.outScene(); return !!o && o.alpha > 0.95 }, null, { timeout: 15000 })
      await page.screenshot({ path: shotPath(`screenshots/pirates-cine-${kind}-${label}.png`) })
      console.log('pirates cine', kind, label, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
      await page.close()
    }
  }
}
if (names.includes('arrival')) { // Q375 / Q620: the first-arrival tour of village 1, one picture per phase (the player view with the bars coming in, the flight in, the orbit, the flight back) and one just after (the bars going, the time running again), desktop and touch (800x330). Logs the clock and the ship at each picture: frozen until the end.
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?x=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(3000) // (the chase camera settles first: the scene starts from the player's real view)
    await page.screenshot({ path: shotPath(`screenshots/arrival-${label}-0-before.png`) })
    await page.evaluate(() => window.__spike.arrivalTour(1))
    const state = () => page.evaluate(() => { const t = window.__spike.tour(), s = window.__spike.sim(); return { phase: t?.phase ?? 'over', t: t ? Math.round(t.t * 100) / 100 : undefined, tod: Math.round(window.__spike.time().tod * 1000) / 1000, ship: [Math.round(s.x * 100) / 100, Math.round(s.z * 100) / 100] } })
    for (const [name, at] of [['1-hold', 0.3], ['2-in', 0.6 + 0.65], ['3-orbit', 0.6 + 1.3 + 2.4], ['4-out', -0.65]]) { // (scene seconds, each about halfway through its phase; negative = from the end. The scene steps 1/60 s a frame, so headless at ~8 fps is slow, not wrong)
      await page.waitForFunction((a) => { const t = window.__spike.tour(); return !t || t.t >= (a < 0 ? t.length + a : a) }, at, { timeout: 120000, polling: 16 })
      console.log('arrival', label, name, JSON.stringify(await state()))
      await page.screenshot({ path: shotPath(`screenshots/arrival-${label}-${name}.png`) })
    }
    await page.waitForFunction(() => !window.__spike.tour(), null, { timeout: 120000 })
    await page.waitForTimeout(1000)
    console.log('arrival', label, '5-after', JSON.stringify(await state()))
    await page.screenshot({ path: shotPath(`screenshots/arrival-${label}-5-after.png`) })
    console.log('arrival', label, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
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
    await page.screenshot({ path: shotPath(`screenshots/mesa-${label}.png`) })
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
    await page.screenshot({ path: process.env.CREW_VIEW ? `/tmp/chars-${label}-x.png` : shotPath(`screenshots/chars-${label}.png`) })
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
    await page.screenshot({ path: shotPath(`screenshots/chars-sink-${f.hull}.png`) })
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
  await page.screenshot({ path: shotPath('screenshots/rescue-hint.png') }) // desktop: the Take aboard hint over the controls panel
  const st = await page.evaluate(() => window.__spike.stranded())
  const site = st.sites[0]
  await page.evaluate((s) => { window.__spike.setControls(false); window.__spike.focus(s.x, s.y + 1, s.z); window.__spike.view(0.6, 0.2, 7) }, site)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/rescue-camp.png') })
  await page.evaluate(() => { window.__spike.focus(); window.__spike.view(0, 0.5, 30); window.__spike.exploreAll(1500) })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/rescue-minimap.png') })
  await page.keyboard.press('KeyE')
  await page.waitForTimeout(3000)
  console.log('rescue state', JSON.stringify(await page.evaluate(() => window.__spike.stranded())))
  await page.waitForTimeout(3000)
  for (const [label, v] of [['deck-rear', [0.5, 0.55, 8]], ['deck-front', [2.7, 0.5, 8]], ['deck-high', [1.6, 1.1, 9]], ['deck-side', [-1.5, 0.3, 7]]]) { // orbit the deck (the sails hide it from straight behind)
    await page.evaluate((a) => { const p = window.__spike.shipPos(); window.__spike.focus(p.x, p.y + 2.8, p.z); window.__spike.view(...a) }, v)
    await page.waitForTimeout(2000)
    await page.screenshot({ path: shotPath(`screenshots/rescue-${label}.png`) })
  }
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/rescue-map.png') })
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
    await page.screenshot({ path: shotPath('screenshots/homecoming-hint.png') })
    await page.evaluate(() => { window.__spike.exploreAll(900) })
    await page.keyboard.press('KeyM') // the map while the traveller is still aboard: the person mark by the house
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath('screenshots/homecoming-map.png') })
    await page.keyboard.press('KeyM')
    await page.evaluate(() => { window.__spike.setControls(false); const h = window.__spike.homecoming(), p = window.__spike.shipPos(), q = h.piers[1]; window.__spike.focus((p.x + q.x) / 2, p.y + 2.5, (p.z + q.z) / 2); window.__spike.view(0.5, 0.3, 24) }) // from behind the ship: the deck, the pier and the village beyond
    await page.waitForTimeout(800)
    await page.evaluate(() => window.__spike.dockedNow(undefined, undefined, true)) // Q302: a free dock is offered here now, so Interact only docks: put the ship straight into the village (Q472: the traveller aboard is brought home by itself, no menu row)
    await page.waitForTimeout(450)
    console.log('homecoming landing', JSON.stringify(await page.evaluate(() => window.__spike.homecoming().landing)))
    await page.screenshot({ path: shotPath('screenshots/homecoming-walk.png') })
    await page.waitForFunction(() => window.__spike.homecoming().home.length > 0, null, { timeout: 90000 }) // (headless rendering is slow: the 1.5 s walk takes a while)
    await page.waitForTimeout(1500)
    const h = await page.evaluate(() => window.__spike.homecoming())
    console.log('homecoming after', JSON.stringify(h))
    await page.evaluate(() => { const q = window.__spike.homecoming().piers[1]; window.__spike.focus(q.x, q.y + 1.2, q.z); window.__spike.view(0.8, 0.25, 10) })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: shotPath('screenshots/homecoming-village.png') })
    await page.keyboard.press('KeyM')
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath('screenshots/homecoming-map-home.png') })
    await page.close()
    const touch = await open('homecoming', { width: 667, height: 375 }, '&touch')
    await touch.evaluate(() => window.__spike.advance(1))
    await touch.waitForTimeout(2000)
    await touch.screenshot({ path: shotPath('screenshots/homecoming-touch.png') })
    await touch.close()
  }
  if (names.includes('homecoming-whole')) {
    const page = await open('homecoming-whole')
    await page.evaluate(() => { window.__spike.setControls(false); window.__spike.advance(30) })
    await page.waitForTimeout(1500)
    console.log('homecoming-whole', JSON.stringify(await page.evaluate(() => window.__spike.homecoming())))
    await page.screenshot({ path: shotPath('screenshots/homecoming-whole.png') })
    await page.close()
  }
  console.log('homecoming', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('top-row')) { // Q626: the touch top row (Pause, Map, Book, ?: no slot for the old Back button) at 800x330, 667x375 and 844x390 in the village list (dock-menu), the train menu (train-dock-menu) and play (dock-menu-less scene 'village-home'): screenshots/top-row-<screen>-<size>.png (not in the default list)
  const errors = []
  for (const [size, viewport] of [['800x330', { width: 800, height: 330 }], ['667x375', { width: 667, height: 375 }], ['844x390', { width: 844, height: 390 }]]) {
    for (const [screen, scene] of [['village', 'dock-menu'], ['train', 'train-dock-menu'], ['play', 'village-home']]) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => { navigator.getGamepads = () => [] })
      await page.goto(`${base}?scene=${scene}&touch`)
      await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
      await page.evaluate(() => window.__spike.advance(1))
      await page.waitForTimeout(2000)
      await page.screenshot({ path: shotPath(`screenshots/top-row-${screen}-${size}.png`) })
      await page.close()
    }
  }
  console.log('top-row', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('menu-ui')) { // the village (dock) menu skin (Q296 phase 1): desktop 1280x720, keyboard path, and touch at 800x330, 844x390, 667x375, and a night one: screenshots/menu-dock-*.png (with the mayor's portrait window, Q327) only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-844x390', { width: 844, height: 390 }, '&touch'], ['touch-667x375', { width: 667, height: 375 }, '&touch'], ['night-desktop', { width: 1280, height: 720 }, '']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=dock-menu${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    if (process.env.SHOT_TOAST) await page.evaluate((t) => window.__spike.toast(t, 30), process.env.SHOT_TOAST) // (Q331: SHOT_TOAST=<text>: a toast while the menu is open, to see where it goes)
    if (label.startsWith('night')) await page.evaluate(() => window.__spike.setTime(440))
    await page.waitForTimeout(2000)
    await page.screenshot({ path: shotPath(`screenshots/menu-dock-${label}.png`) })
    await page.close()
  }
  console.log('menu-ui', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('book')) { // Q384 / Q405: the ship's book (the Quests menu's six tabs: Quests, News, Inventory, Personnel, Purse, Ship), desktop 1280x720 and touch 800x330 / 667x375 / 844x390, with timber aboard, a quest, a few events and travellers aboard: screenshots/book-<size>-<tab>.png only (not in the default list; replaces the Q354 event-log case)
  const errors = []
  const tabs = ['quests', 'news', 'inventory', 'personnel', 'purse', 'ship']
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47'], ['touch-844x390', { width: 844, height: 390 }, '&touch&insets=0,47,21,47'], ['desktop-ship', { width: 1280, height: 720 }, '&vessel=ship'], ['touch-800x330-ship', { width: 800, height: 330 }, '&touch&vessel=ship']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => {
      const s = window.__spike
      for (const e of [{ kind: 'found', v: 1 }, { kind: 'boarded', v: 1 }, { kind: 'timberTask', v: 2 }, { kind: 'timberLoaded', v: 0, n: 1 }, { kind: 'found', v: 2 }, { kind: 'dockBuilt', v: 2 }, { kind: 'routeOpen', v: 2, to: 0 }, { kind: 'home', v: 1, n: 1, of: 2 }, { kind: 'boarded', v: 1 }, { kind: 'home', v: 1, n: 2, of: 2 }, { kind: 'restored', v: 1 }]) s.addEvent(e)
      s.setTimberJobs?.([1], 2)
      s.setRescued?.(3)
      for (const [k, g] of [['bounty', 40], ['timber', 15], ['loot', 30], ['salvage', 20]]) s.earn?.(k, g) // (Q405: the Purse tab's ledger)
      s.advance(1)
    })
    await page.keyboard.press('KeyK') // (a first gesture)
    if (query.includes('touch')) await page.evaluate(() => window.__spike.openQuests?.())
    else await page.keyboard.press('KeyQ')
    await page.waitForTimeout(600)
    for (const tab of tabs) {
      await page.evaluate((n) => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf(n)) }, tab) // (Q688: by name: the strip has no Photos tab before the camera)
      await page.waitForTimeout(400)
      await page.screenshot({ path: shotPath(`screenshots/book-${label}-${tab}.png`) })
      console.log('book', label, tab, JSON.stringify(await page.evaluate(() => { const q = window.__spike.quests(); return { tab: q.page, sel: q.sel, rows: q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}`) } })))
    }
    await page.evaluate(() => window.__spike.setHaroldStage(1)); await page.waitForTimeout(400) // (Q688: with Harold's camera the strip gains Photos)
    console.log('book', label, 'tabs with the camera', JSON.stringify(await page.evaluate(() => window.__spike.quests().tabs)))
    await page.screenshot({ path: shotPath(`screenshots/book-${label}-camera-strip.png`) })
    await page.close()
  }
  // Q474 / Q591 slice 7: the Inventory tab in the sailboat (hold 4 of 8: 1 load of timber + 2 travellers), the lumber row HELD (Enter down for half the hold: the ring half full), then held to the end (one load tossed: the hold shrinks, a log lies behind), desktop, pad and touch 800x330: screenshots/book-toss-<size>-<inventory|holding|after>.png
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['pad', { width: 1280, height: 720 }, '&pad=playstation'], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=sailboat${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => { const s = window.__spike; s.setTimberJobs?.([], 1); s.setRescued?.(2); s.earn?.('bounty', 40); s.advance(1) })
    await page.keyboard.press('KeyK')
    await page.evaluate(() => window.__spike.openQuests?.())
    await page.waitForTimeout(500)
    await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('inventory')) })
    await page.waitForTimeout(400)
    await page.screenshot({ path: shotPath(`screenshots/book-toss-${label}-inventory.png`) })
    const rows = () => page.evaluate(() => { const q = window.__spike.quests(); return { page: q.page, sel: q.sel, rows: q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}`) } })
    console.log('toss', label, 'before', JSON.stringify(await rows()))
    await page.keyboard.down('Enter')
    await page.waitForTimeout(300) // (half of TUNING.holdList.hold: nothing tossed yet, the ring half full)
    await page.screenshot({ path: shotPath(`screenshots/book-toss-${label}-holding.png`) })
    console.log('toss', label, 'holding', JSON.stringify(await rows()))
    await page.waitForTimeout(900)
    await page.keyboard.up('Enter')
    await page.waitForTimeout(300)
    await page.screenshot({ path: shotPath(`screenshots/book-toss-${label}-after.png`) })
    console.log('toss', label, 'after', JSON.stringify(await rows()), JSON.stringify(await page.evaluate(() => window.__spike.timber?.())))
    await page.close()
  }
  console.log('book', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('book-crew')) { // Q636: the Crew tab's working spots on the large ship (3 Mates) with 4 travellers aboard, desktop 1280x720 and touch 667x375: the list (spots empty), the picker (Down onto the first spot, Enter), the list again (Enter on a traveller: the spot filled), then Down x3 (to the end: a phone's list scrolls there; no Close row since Q696): screenshots/book-crew-<size>-<list|pick|filled|end>.png only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=shipLarge${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => { const s = window.__spike; s.setRescued?.(4); s.advance(1) })
    await page.keyboard.press('KeyK')
    await page.evaluate(() => window.__spike.openQuests?.())
    await page.waitForTimeout(500)
    await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('personnel')) })
    await page.waitForTimeout(400)
    const rows = () => page.evaluate(() => { const q = window.__spike.quests(); return { sel: q.sel, rows: q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}${r.enabled ? '' : ' (grey)'}`) } })
    for (const [step, key] of [['list', null], ['pick', 'Enter'], ['filled', 'Enter'], ['end', 'End']]) {
      if (step === 'pick') { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100) } // (the Captain row is enabled since Q657 and holds the focus: step onto the first spot first)
      if (key === 'End') { for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(40) } } else if (key) await page.keyboard.press(key)
      await page.waitForTimeout(400)
      await page.screenshot({ path: shotPath(`screenshots/book-crew-${label}-${step}.png`) })
      console.log('book-crew', label, step, JSON.stringify(await rows()))
    }
    await page.close()
  }
  console.log('book-crew', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('battle-crew')) { // Q657 S4: the targeting panel with the pirates' crew line (skills + traits) under each ship's bars: the large pirate, desktop 1280x720 and touch 667x375 / 800x600. Writes screenshots/q657/<date>-s4-targeting-*.png
  const { shotPath } = await import('./shotPath.mjs')
  const errors = []
  for (const [w, h, query] of [[1280, 720, ''], [667, 375, '&touch'], [800, 600, '&touch']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?scene=battle-large&seed=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.waitForTimeout(5000)
    await page.screenshot({ path: shotPath(`screenshots/q657/s4-targeting-${w}x${h}.png`) })
    await page.close()
  }
  console.log('battle-crew', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('book-skills')) { // Q657: 'Your skills' in the sailboat's Crew tab, desktop 1280x720 and touch 667x375: the Crew list (Captain row: '6 points to spend'), 'Your skills' (Enter), the Pilot row half held (Enter down 300 ms: the ring half full), after the hold (a point added), then the respec row focused and held (Q667: the sparks, every point back), then the first-sail tips scene (the skills line): screenshots/book-skills-<size>-<list|open|holding|added|respec|respec-holding|respecced|tips>.png only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=sailboat${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.keyboard.press('KeyK')
    await page.evaluate(() => window.__spike.openQuests?.())
    await page.waitForTimeout(500)
    await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('personnel')) })
    await page.waitForTimeout(400)
    const rows = () => page.evaluate(() => { const q = window.__spike.quests(); return { sel: q.sel, rows: q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}${r.enabled ? '' : ' (grey)'}`) } })
    const snap = async (step) => { await page.waitForTimeout(400); await page.screenshot({ path: shotPath(`screenshots/book-skills-${label}-${step}.png`) }); console.log('book-skills', label, step, JSON.stringify(await rows())) }
    await snap('list')
    await page.keyboard.press('Enter'); await snap('open')
    await page.keyboard.down('Enter'); await page.waitForTimeout(300); await snap('holding')
    await page.waitForTimeout(900); await page.keyboard.up('Enter'); await snap('added')
    for (let i = 0; i < 8; i++) { const q = await rows(); if (q.rows[q.sel]?.startsWith('Respec')) break; await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120) } // (Q667: down to the sparking respec row, then hold it: every point back)
    await snap('respec')
    await page.keyboard.down('Enter'); await page.waitForTimeout(300); await snap('respec-holding'); await page.waitForTimeout(900); await page.keyboard.up('Enter'); await snap('respecced') // (as the Pilot hold: the screenshot in the middle keeps the frames coming in the headless browser)
    await page.close()
    const tp = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    tp.on('pageerror', (e) => errors.push(e.message))
    await tp.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await tp.goto(`${base}?scene=first-sail-tips&auto${query}`)
    await tp.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    for (let i = 0; i < 3; i++) { await tp.waitForTimeout(3500); await tp.keyboard.press('Enter'); await tp.waitForTimeout(300); await tp.keyboard.press('Enter') } // (a line types out; Enter shows the rest of it, the next Enter goes on: two presses a line, stop on the fourth, the skills line)
    await tp.waitForTimeout(1500)
    await tp.keyboard.press('Enter')
    await tp.waitForTimeout(1500)
    await tp.screenshot({ path: shotPath(`screenshots/book-skills-${label}-tips.png`) })
    await tp.close()
  }
  console.log('book-skills', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('book-mates')) { // Q657 S2: a traveller working a Mate spot on the large ship (4 travellers aboard), desktop 1280x720 and touch 667x375: the picker (each row names the first trait), the list with the spot filled (name, trait and cut), 'Your skills' (Up onto the Captain, Enter: the crew's level beside yours where a Mate beats you): screenshots/book-mates-<size>-<pick|filled|skills>.png only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=shipLarge${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => { const s = window.__spike; s.setRescued?.(4); s.advance(1) })
    await page.keyboard.press('KeyK')
    await page.evaluate(() => window.__spike.openQuests?.())
    await page.waitForTimeout(500)
    await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('personnel')) })
    await page.waitForTimeout(400)
    const rows = () => page.evaluate(() => { const q = window.__spike.quests(); return { sel: q.sel, rows: q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}${r.enabled ? '' : ' (grey)'}`) } })
    const snap = async (step) => { await page.waitForTimeout(400); await page.screenshot({ path: shotPath(`screenshots/book-mates-${label}-${step}.png`) }); console.log('book-mates', label, step, JSON.stringify(await rows())) }
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100)
    await page.keyboard.press('Enter'); await snap('pick')
    await page.keyboard.press('Enter'); await snap('filled')
    await page.keyboard.press('ArrowUp'); await page.waitForTimeout(100)
    await page.keyboard.press('Enter'); await snap('skills')
    await page.close()
  }
  console.log('book-mates', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('inn-hire')) { // Q657 S3 (Q406): hiring at the Inn, desktop 1280x720 and touch 667x375, the medium ship at the home village: the Inn (Hire crew (n)), the candidates (name, trait, P3 F1 T2 E1, cut), the first row held half way (the ring), after the hold (the villager is aboard: the Inn row counts one fewer), the Crew tab (the spot reads 'Name · hired · n %'), its 'Let them go' screen: screenshots/inn-hire-<size>-<inn|list|holding|hired|crew|letgo>.png only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=ship${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    const sp = await page.evaluate(() => window.__spike.dockSpots().find((d) => d.vi === 0))
    await page.evaluate((d) => { window.__spike.teleport(d.x, d.z, d.heading); window.__spike.advance(1) }, sp)
    await page.evaluate(() => window.__spike.dockNow())
    for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { window.__spike.advance(0.5); return window.__spike.dock().phase === 'docked' })) break }
    await page.waitForTimeout(2500)
    for (let i = 0; i < 8 && await page.evaluate(() => window.__spike.talk() !== null); i++) { await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) }
    const rows = () => page.evaluate(() => { const v = window.__spike.visit(); return { screen: v.screen, choices: v.choices.map((r) => `${r.id}${r.enabled ? '' : ' (grey)'}`) } })
    const snap = async (step) => { await page.waitForTimeout(500); await page.screenshot({ path: shotPath(`screenshots/inn-hire-${label}-${step}.png`) }); console.log('inn-hire', label, step, JSON.stringify(await rows())) }
    await page.evaluate(() => window.__spike.dockRow('inn')); await snap('inn')
    await page.evaluate(() => window.__spike.dockRow('hireCrew')); await snap('list')
    await page.keyboard.down('Enter'); await page.waitForTimeout(350); await snap('holding')
    await page.waitForTimeout(3500); await page.keyboard.up('Enter'); await snap('hired') // (headless draws slowly: the hold needs a few seconds of frames)
    await page.keyboard.press('KeyK')
    await page.evaluate(() => window.__spike.openQuests?.())
    await page.waitForTimeout(500)
    await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('personnel')) })
    await page.waitForTimeout(400)
    const qrows = () => page.evaluate(() => { const q = window.__spike.quests(); return { sel: q.sel, rows: q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}${r.enabled ? '' : ' (grey)'}`) } })
    await page.waitForTimeout(300); await page.screenshot({ path: shotPath(`screenshots/inn-hire-${label}-crew.png`) }); console.log('inn-hire', label, 'crew', JSON.stringify(await qrows()))
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100)
    await page.keyboard.press('Enter'); await page.waitForTimeout(500)
    await page.screenshot({ path: shotPath(`screenshots/inn-hire-${label}-letgo.png`) }); console.log('inn-hire', label, 'letgo', JSON.stringify(await qrows()))
    await page.close()
  }
  console.log('inn-hire', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('spyglass')) { // Q677: the spyglass near lighthouse 0 with a pirate ship between the ship and it, to one side; desktop 1280x720 (a REAL Y key opens it, Equal zooms, Escape closes) and touch 667x375 with insets (openGlassNow); screenshots/spyglass-<label>-<open|zoom|lighthouse|pirate>.png; the console says what is named, whether the world stood still and whether the orbit camera was left alone
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=ship${query}`)
    await page.waitForFunction(() => window.__spike && window.__spike.pirates, null, { timeout: 30000 })
    await page.evaluate(() => { window.__spike.setTime(200); window.__spike.advance(1) })
    const l = (await page.evaluate(() => window.__spike.lighthouses()))[0]
    await page.evaluate((l) => { const px = l.x + 105, pz = l.z + 50, dx = l.x - px, dz = l.z - pz; window.__spike.teleport(px, pz, Math.atan2(-dx, -dz)); window.__spike.exploreAll(500); window.__spike.advance(2) }, l)
    await page.waitForTimeout(1500)
    const px = l.x + 105, pz = l.z + 50, len = Math.hypot(l.x - px, l.z - pz), ux = (l.x - px) / len, uz = (l.z - pz) / len, bx = px + ux * len * 0.55 - uz * 22, bz = pz + uz * len * 0.55 + ux * 22 // (between the ship and the lighthouse, to one side: in sight, in range, clear of the tower)
    const before = await page.evaluate(() => ({ dist: window.__spike.camDistance(), tod: window.__spike.time().tod }))
    await page.evaluate(([x, z]) => { window.__spike.placePirate(0, x, z, 0); window.__spike.advance(0) }, [bx, bz])
    if (label === 'desktop') await page.keyboard.press('KeyY'); else await page.evaluate(() => window.__spike.openGlassNow())
    await page.waitForTimeout(900)
    const gl = () => page.evaluate(() => { const g = window.__spike.glass(); return { on: g.on, zoom: g.zoom, fov: g.fov && Math.round(g.fov * 10) / 10, frozen: g.frozen, focus: g.focus, lines: g.lines, cands: g.cands.map((c) => c.key), hidden: g.hidden } })
    console.log('spyglass', label, 'open', JSON.stringify(await gl()))
    await page.screenshot({ path: shotPath(`screenshots/spyglass-${label}-open.png`) })
    if (label === 'desktop') { for (let i = 0; i < 2; i++) { await page.keyboard.press('Equal'); await page.waitForTimeout(150) } await page.waitForTimeout(700); console.log('spyglass', label, 'zoom', JSON.stringify(await gl())); await page.screenshot({ path: shotPath(`screenshots/spyglass-${label}-zoom.png`) }) }
    await page.evaluate((l) => { const g = window.__spike.glass(); window.__spike.aimGlassAt(l.x, g.cands.find((c) => c.key === 'lh:0')?.y ?? l.baseY + 10, l.z) }, l)
    await page.waitForTimeout(800); console.log('spyglass', label, 'lighthouse', JSON.stringify(await gl())); await page.screenshot({ path: shotPath(`screenshots/spyglass-${label}-lighthouse.png`) })
    await page.evaluate(() => { const c = window.__spike.glass().cands.find((c) => c.key.startsWith('pirate:')); if (c) window.__spike.aimGlassAt(c.x, c.y, c.z) })
    await page.waitForTimeout(800); console.log('spyglass', label, 'pirate', JSON.stringify(await gl())); await page.screenshot({ path: shotPath(`screenshots/spyglass-${label}-pirate.png`) })
    const todA = await page.evaluate(() => window.__spike.time().tod); await page.waitForTimeout(1000); const todB = await page.evaluate(() => window.__spike.time().tod)
    console.log('spyglass', label, 'time stood still:', todA === todB, 'tod', todA, todB)
    if (label === 'desktop') await page.keyboard.press('Escape'); else await page.evaluate(() => window.__spike.closeGlassNow())
    await page.waitForTimeout(500)
    const after = await page.evaluate(() => ({ dist: window.__spike.camDistance(), on: window.__spike.glass().on, frozen: window.__spike.glass().frozen }))
    console.log('spyglass', label, 'closed:', JSON.stringify(after), 'camDistance unchanged:', after.dist === before.dist, `(${before.dist} -> ${after.dist})`)
    await page.close()
  }
  console.log('spyglass', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('harold')) { // Q660 S2: Harold, his camera and Chubs; desktop 1280x720 (REAL keys Y, F, Escape; the visit by __spike rows); screenshots/harold-<step>.png: the house cats from the normal camera, Harold's Store row, his talk (the camera handed over), the quest in the Logbook, Chubs in the spyglass (named), the photo taken, the Show Harold row and the paid talk
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); indexedDB.deleteDatabase('shifting-sands-photos') } catch { /* fresh */ } })
  await page.goto(`${base}?x=1&vessel=sailboat`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => { window.__spike.setTime(200); window.__spike.exploreAll(3000); window.__spike.perfectDocks(); window.__spike.advance(1) }) // (every village found and every dock built: only the home village has a dock at the start of a game, so Harold's Store opens once his village has one)
  await page.waitForTimeout(1500)
  const snap = async (step, wait = 600) => { await page.waitForTimeout(wait); await page.screenshot({ path: shotPath(`screenshots/harold-${step}.png`) }); console.log('harold', step) }
  const pets = () => page.evaluate(() => window.__spike.pets())
  const info = await pets()
  console.log('harold', 'place', JSON.stringify(info.harold), 'groups', JSON.stringify(info.groups))
  const sp = await page.evaluate((vi) => window.__spike.dockSpots().find((d) => d.vi === vi), info.harold.vi)
  const sailTo = async (distOff) => { // the ship on the lane of the dock, `distOff` m before it (the lane's own start is the approach)
    await page.evaluate(([d]) => { window.__spike.teleport(d.x, d.z, d.heading); window.__spike.exploreAll(500); window.__spike.advance(1) }, [sp, distOff])
  }
  await sailTo(0); await page.waitForTimeout(1500)
  // 1. the house cats from the normal camera (Chubs among them)
  await page.evaluate(() => { const g = window.__spike.pets().groups[0], y = window.__spike.groundCheck(g.x, g.z).exact; window.__spike.focus(g.x, y + 0.5, g.z); window.__spike.view(0.8, 0.55, 9) })
  await page.waitForTimeout(2500); console.log('harold', 'cats', JSON.stringify(await pets()))
  await snap('cats', 300)
  await page.evaluate(() => { const g = window.__spike.pets().groups[0], y = window.__spike.groundCheck(g.x, g.z).exact; window.__spike.focus(g.x, y - 0.25, g.z); window.__spike.view(0.5, 0.3, 3) })
  await snap('chubs-close', 1200)
  await page.evaluate(() => { window.__spike.view(3.6, 0.25, 2.6) }); await snap('chubs-front', 1200)
  await page.evaluate(() => window.__spike.focus())
  // 2. dock, the Store, Harold's row
  await page.evaluate(() => window.__spike.dockNow())
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { window.__spike.advance(0.5); return window.__spike.dock().phase === 'docked' })) break }
  await page.waitForTimeout(2500)
  for (let i = 0; i < 8 && await page.evaluate(() => window.__spike.talk() !== null); i++) { await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) }
  const rows = () => page.evaluate(() => { const v = window.__spike.visit(); return { screen: v.screen, choices: v.choices.map((r) => `${r.id}${r.enabled ? '' : ' (grey)'}`) } })
  await page.evaluate(() => window.__spike.dockRow('store')); await snap('store-row') // (Q720: the Store is on the top screen); console.log('harold', 'store', JSON.stringify(await rows()), 'stage', (await page.evaluate(() => window.__spike.photo())).stage)
  // 3. his talk: the camera is handed over
  await page.evaluate(() => window.__spike.dockRow('haroldAsk')); await page.waitForTimeout(1200)
  await page.keyboard.press('Enter'); await page.waitForTimeout(250); await page.keyboard.press('Enter'); await page.waitForTimeout(250); await page.keyboard.press('Enter'); await page.waitForTimeout(2500) // (finish line 1, on to line 2)
  console.log('harold', 'talk', JSON.stringify(await page.evaluate(() => window.__spike.talk())), 'photo', JSON.stringify(await page.evaluate(() => { const p = window.__spike.photo(); return { camera: p.camera, stage: p.stage } })))
  await snap('talk-camera', 200)
  await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(300)
  console.log('harold', 'store after', JSON.stringify(await rows()), 'waypoint', JSON.stringify(await page.evaluate(() => window.__spike.waypoint?.())), 'toasts', JSON.stringify(await page.evaluate(() => window.__spike.toasts())))
  // 4. the quest in the Logbook
  await page.evaluate(() => { window.__spike.openQuests?.(); const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('quests')) }); await page.waitForTimeout(700)
  console.log('harold', 'quests', JSON.stringify(await page.evaluate(() => { const q = window.__spike.quests(); return q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}`) })))
  await snap('quest', 200)
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  // 5. Chubs in the spyglass, from the water beside the village
  await page.evaluate(([d]) => { window.__spike.teleport(d.x, d.z, d.heading); window.__spike.advance(2) }, [sp])
  await page.waitForTimeout(1500)
  await page.evaluate(() => { window.__spike.openQuests?.(); const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('quests')); s.chooseQuestRow(0) }); await page.waitForTimeout(600) // (the quest's waypoint, chosen again: it must move on to Harold's village with the photo)
  console.log('harold', 'waypoint before the photo', JSON.stringify((await page.evaluate(() => window.__spike.waypoint()).then((w) => w.waypoint))))
  await page.keyboard.press('KeyY'); await page.waitForTimeout(900)
  const gl = () => page.evaluate(() => { const g = window.__spike.glass(); return { on: g.on, zoom: g.zoom, lines: g.lines, focus: g.focus, cands: g.cands.map((c) => c.key), hidden: g.hidden } })
  console.log('harold', 'glass open', JSON.stringify(await gl()))
  await page.evaluate(() => { const c = window.__spike.glass().cands.find((c) => c.key === 'chubs'); if (c) { window.__spike.glassZoomTo(4); window.__spike.aimGlassAt(c.x, c.y, c.z) } })
  await page.waitForTimeout(900); console.log('harold', 'chubs', JSON.stringify(await gl()))
  await snap('spyglass-chubs', 300)
  // 6. the photo: the quest moves on
  await page.evaluate(() => window.__spike.holdPhotoFlash(true)); await page.keyboard.press('KeyF'); await page.waitForTimeout(500)
  await snap('photo-flash', 100); await page.evaluate(() => window.__spike.holdPhotoFlash(false)); await page.waitForTimeout(1500)
  console.log('harold', 'after photo', JSON.stringify(await page.evaluate(() => { const p = window.__spike.photo(); return { stage: p.stage, toasts: window.__spike.toasts(), waypoint: window.__spike.waypoint?.() } })))
  await snap('photo-taken', 200)
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  await page.evaluate(() => { window.__spike.openQuests?.(); const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('quests')) }); await page.waitForTimeout(700)
  console.log('harold', 'quests 2', JSON.stringify(await page.evaluate(() => window.__spike.quests().rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}`))))
  await snap('quest-show', 200)
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  // 7. back at the village: Show Harold, the paid talk
  const coins0 = await page.evaluate(() => window.__spike.purse().coins)
  await page.evaluate(([d]) => { window.__spike.teleport(d.x, d.z, d.heading); window.__spike.advance(1) }, [sp]); await page.waitForTimeout(800)
  await page.evaluate(() => window.__spike.dockNow())
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { window.__spike.advance(0.5); return window.__spike.dock().phase === 'docked' })) break }
  await page.waitForTimeout(2500)
  for (let i = 0; i < 8 && await page.evaluate(() => window.__spike.talk() !== null); i++) { await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) }
  await page.evaluate(() => window.__spike.dockRow('store'))
  await snap('show-row'); console.log('harold', 'store 2', JSON.stringify(await rows()), 'coins', coins0)
  await page.evaluate(() => window.__spike.dockRow('haroldShow')); await page.waitForTimeout(1500)
  await page.keyboard.press('Enter'); await page.waitForTimeout(250); await page.keyboard.press('Enter'); await page.waitForTimeout(2500)
  console.log('harold', 'paid talk', JSON.stringify(await page.evaluate(() => window.__spike.talk())), 'coins', coins0, '->', await page.evaluate(() => window.__spike.purse().coins), 'stage', (await page.evaluate(() => window.__spike.photo())).stage)
  await snap('paid-talk', 200)
  await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(300)
  console.log('harold', 'store 3', JSON.stringify(await rows()))
  await page.close()
  console.log('harold', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('spyglass-photo')) { // Q678 / Q660 S2: photography in the spyglass (the camera is Harold's gift: __spike.setHaroldStage(1) stands for his talk): the masthead view with the own boat hidden, a SUBJECT photo of Chubs (aimed at, F / the shutter; Harold's quest must move on and the photo be stored), a FREE photo of empty sand, the shutter's flash, and the Logbook's Photos tab with both; desktop 1280x720 (REAL keys Y and F) and touch 667x375 with insets (openGlassNow, takeGlassPhotoNow: the touch PHOTO button is in the shot); screenshots/spyglass-photo-<label>-<masthead|job|flash|free|photos>.png, the stored pictures as .jpg beside them
  const errors = []
  const { writeFileSync } = await import('node:fs')
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); indexedDB.deleteDatabase('shifting-sands-photos') } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=sailboat${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => { window.__spike.setTime(200); window.__spike.exploreAll(3000); window.__spike.advance(1) })
    const info0 = await page.evaluate(() => window.__spike.pets())
    const g0 = info0.groups[0]
    // the ship 60 m from the cats' home, facing them
    await page.evaluate((g) => { const s = window.__spike.sim(), a = Math.atan2(s.x - g.x, s.z - g.z); window.__spike.teleport(g.x + Math.sin(a) * 60, g.z + Math.cos(a) * 60, Math.atan2(-(g.x - (g.x + Math.sin(a) * 60)), -(g.z - (g.z + Math.cos(a) * 60)))); window.__spike.advance(2) }, g0)
    await page.waitForTimeout(1500)
    const info = () => page.evaluate(() => { const p = window.__spike.photo(), g = window.__spike.glass(); return { camera: p.camera, stage: p.stage, frozen: g.frozen, focus: g.focus, lines: g.lines } })
    console.log('spyglass-photo', label, 'before the camera', JSON.stringify(await info()))
    if (label === 'desktop') { await page.keyboard.press('KeyY'); await page.waitForTimeout(900); await page.keyboard.press('KeyF'); await page.waitForTimeout(600); console.log('spyglass-photo', label, 'F without a camera', JSON.stringify(await info()), 'stored', JSON.stringify((await page.evaluate(() => window.__spike.photos())).stored)); await page.screenshot({ path: shotPath(`screenshots/spyglass-photo-${label}-nocamera.png`) }); await page.keyboard.press('Escape'); await page.waitForTimeout(500) }
    console.log('spyglass-photo', label, 'camera given: stage', await page.evaluate(() => window.__spike.setHaroldStage(1)))
    if (label === 'desktop') await page.keyboard.press('KeyY'); else await page.evaluate(() => window.__spike.openGlassNow())
    await page.waitForTimeout(900)
    // the masthead view, looking down toward the own bow (the boat is hidden: only the world)
    await page.evaluate(() => { const g = window.__spike.glass(), e = g.eye, R = 30; window.__spike.glassZoomTo(2); window.__spike.aimGlassAt(e.x - Math.sin(g.heading) * R, e.y - 30, e.z - Math.cos(g.heading) * R) })
    await page.waitForTimeout(800); await page.screenshot({ path: shotPath(`screenshots/spyglass-photo-${label}-masthead.png`) })
    // Chubs: aim at him, take the photo
    await page.evaluate(() => window.__spike.glassZoomTo(4))
    await page.evaluate(() => { const c = window.__spike.glass().cands.find((c) => c.key === 'chubs'); if (c) window.__spike.aimGlassAt(c.x, c.y, c.z) })
    await page.waitForTimeout(800); console.log('spyglass-photo', label, 'aimed', JSON.stringify(await info()))
    await page.screenshot({ path: shotPath(`screenshots/spyglass-photo-${label}-job.png`) })
    await page.evaluate(() => window.__spike.holdPhotoFlash(true))
    if (label === 'desktop') await page.keyboard.press('KeyF'); else await page.evaluate(() => window.__spike.takeGlassPhotoNow())
    await page.waitForTimeout(500); await page.screenshot({ path: shotPath(`screenshots/spyglass-photo-${label}-flash.png`) })
    await page.evaluate(() => window.__spike.holdPhotoFlash(false)); await page.waitForTimeout(1500)
    console.log('spyglass-photo', label, 'after the Chubs photo', JSON.stringify(await info()))
    // a FREE photo: empty sand away from the village
    await page.evaluate(() => { const g = window.__spike.glass(), e = g.eye, R = 100; window.__spike.glassZoomTo(2); window.__spike.aimGlassAt(e.x + Math.sin(g.heading) * R, e.y - 12, e.z + Math.cos(g.heading) * R) })
    await page.waitForTimeout(800); console.log('spyglass-photo', label, 'empty sand', JSON.stringify(await info()))
    await page.screenshot({ path: shotPath(`screenshots/spyglass-photo-${label}-free.png`) })
    if (label === 'desktop') await page.keyboard.press('KeyF'); else await page.evaluate(() => window.__spike.takeGlassPhotoNow())
    await page.waitForTimeout(4000)
    const st = await page.evaluate(() => window.__spike.photos())
    console.log('spyglass-photo', label, 'stored', JSON.stringify(st.stored))
    for (const r of st.stored) { const d = await page.evaluate((k) => window.__spike.photoData(k), r.key); if (d) writeFileSync(shotPath(`screenshots/spyglass-photo-${label}-${r.key.replace(':', '')}.jpg`), Buffer.from(d.split(',')[1], 'base64')) }
    if (label === 'desktop') await page.keyboard.press('Escape'); else await page.evaluate(() => window.__spike.closeGlassNow())
    await page.waitForTimeout(500)
    await page.evaluate(() => { window.__spike.openQuests(); const s = window.__spike; s.setBookTab(s.quests().tabs.indexOf('photos')) })
    await page.waitForTimeout(2500)
    console.log('spyglass-photo', label, 'shelf', JSON.stringify((await page.evaluate(() => window.__spike.photos())).shelf))
    await page.screenshot({ path: shotPath(`screenshots/spyglass-photo-${label}-photos.png`) })
    await page.evaluate(() => window.__spike.chooseQuestRow(0)); await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath(`screenshots/spyglass-photo-${label}-big.png`) })
    await page.close()
  }
  console.log('spyglass-photo', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('spyglass-night')) { // Q678: the spyglass at NIGHT with the ship's lanterns on (the own boat's flames, posts and glows must not show in the view): the sailboat and the dinghy, desktop 1280x720; screenshots/spyglass-night-<vessel>-<closed|open>.png (closed = the boat with its lanterns lit, as a reference)
  const errors = []
  for (const vessel of ['sailboat', 'dinghy']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1&vessel=${vessel}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => { window.__spike.setTime(430); window.__spike.setLanterns('on'); window.__spike.advance(1) })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath(`screenshots/spyglass-night-${vessel}-closed.png`) })
    await page.keyboard.press('KeyY'); await page.waitForTimeout(900)
    await page.evaluate(() => { const g = window.__spike.glass(), e = g.eye, R = 30; window.__spike.glassZoomTo(2); window.__spike.aimGlassAt(e.x - Math.sin(g.heading) * R, e.y - 8, e.z - Math.cos(g.heading) * R) })
    await page.waitForTimeout(800)
    console.log('spyglass-night', vessel, JSON.stringify(await page.evaluate(() => { const g = window.__spike.glass(); return { on: g.on, eye: g.eye, lights: window.__spike.time().shipLights } })))
    await page.screenshot({ path: shotPath(`screenshots/spyglass-night-${vessel}-open.png`) })
    await page.close()
  }
  console.log('spyglass-night', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('store')) { // Q662: the Store (Q720: a row on the village's top screen, beside the Inn), desktop 1280x720 and touch 667x375, the sailboat at the home village with coins: the top screen (Store row), the Store with supplies to buy, the quantity lowered with Left (qty), after the buy (bought: the hold is not full), supplies from village 1 added (sell: Buy greyed 'Hold full', Sell rows), focus moved down (dpad), a row held (holding), the Inventory tab (Supplies row per lot): screenshots/store-<size>-<inn|inn5|store|qty|bought|sell|dpad|holding|inventory>.png only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47'], ['touch-800x330', { width: 800, height: 330 }, '&touch']]) { // (Q725: 800x330, the shortest phone: the top screen's five rows in one column)
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.evaluate(() => window.__spike.earn('bounty', 200))
    const sp = await page.evaluate(() => window.__spike.dockSpots().find((d) => d.vi === 0))
    await page.evaluate((d) => { window.__spike.teleport(d.x, d.z, d.heading); window.__spike.advance(1) }, sp)
    await page.evaluate(() => window.__spike.dockNow())
    for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { window.__spike.advance(0.5); return window.__spike.dock().phase === 'docked' })) break }
    await page.waitForTimeout(2500)
    for (let i = 0; i < 8 && await page.evaluate(() => window.__spike.talk() !== null); i++) { await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) }
    const rows = () => page.evaluate(() => { const v = window.__spike.visit(); return { screen: v.screen, choices: v.choices.map((r) => `${r.id}${r.enabled ? '' : ' (grey)'}`), cargo: window.__spike.cargo().n, coins: window.__spike.purse().coins } })
    const snap = async (step) => { await page.waitForTimeout(500); await page.screenshot({ path: shotPath(`screenshots/store-${label}-${step}.png`) }); console.log('store', label, step, JSON.stringify(await rows())) }
    await snap('top') // (Q720: Mayor, Harbour master, Inn, Store, Set sail)
    await page.evaluate(() => window.__spike.dockRow('store')); await snap('store')
    for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150) } await snap('qty') // (Q669: the quantity lowered from the most, 8, to 5)
    await page.evaluate(() => window.__spike.dockRow('buyGoods')) // (the row event itself, buying the chosen quantity)
    await snap('bought')
    await page.evaluate(() => window.__spike.setCargo([{ from: 1, n: 5, paid: 50 }, { from: 0, n: 3, paid: 30 }])); await snap('sell')
    await page.keyboard.down('ArrowDown'); await page.waitForTimeout(300); await page.screenshot({ path: shotPath(`screenshots/store-${label}-dpad.png`) }); await page.waitForTimeout(900); await page.keyboard.up('ArrowDown') // (focus moves down to Sell supplies)
    await page.keyboard.down('Enter'); await page.waitForTimeout(350); await snap('holding'); await page.keyboard.up('Enter')
    await page.keyboard.press('KeyK')
    await page.evaluate(() => window.__spike.openQuests?.())
    await page.waitForTimeout(500)
    await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('inventory')) })
    await page.waitForTimeout(500); await page.screenshot({ path: shotPath(`screenshots/store-${label}-inventory.png`) })
    await page.keyboard.down('Enter'); await page.waitForTimeout(250); await page.screenshot({ path: shotPath(`screenshots/store-${label}-toss-holding.png`) }) // (Q662 slice 3: the supplies row is held: its ring fills)
    for (let i = 0; i < 6; i++) { await page.waitForTimeout(150); await page.screenshot({ path: shotPath(`screenshots/store-${label}-toss-holding.png`) }) } // (screenshots keep the headless frames coming while the hold fills; the last one stays as the holding shot)
    await page.keyboard.up('Enter'); await page.waitForTimeout(400); await page.screenshot({ path: shotPath(`screenshots/store-${label}-toss-done.png`) }) // (the first lot is gone; the cargo after: console)
    console.log('store', label, 'cargo after toss', JSON.stringify(await page.evaluate(() => window.__spike.cargo().lots)))
    await page.close()
  }
  console.log('store', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('book-scroll')) { // Q627 / Q633 / Q634: the Logbook's Log (40 events) and Almanac (all 13 entries) as ONE scrolled list (no Close row since Q696) and the up / down markers at the right, desktop 1280x720 and touch 800x330 / 667x375 / 844x390: the top of each list, then scrolled (desktop: ArrowDown x12; touch: a tap on the down marker): screenshots/book-scroll-<size>-<log|almanac>-<top|scrolled>.png only (not in the default list)
  const errors = [], kinds = ['found', 'boarded', 'timberLoaded', 'home', 'dockBuilt', 'routeOpen', 'restored', 'pirateSighted']
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47'], ['touch-844x390', { width: 844, height: 390 }, '&touch&insets=0,47,21,47']]) {
    const touch = query.includes('touch'), ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 }), page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?x=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate((ks) => {
      const s = window.__spike
      for (let i = 0; i < 40; i++) s.addEvent({ kind: ks[i % ks.length], v: i % 3, n: 1 + (i % 4), of: 4, to: (i + 1) % 3 })
      for (const id of ['villages', 'pirates', 'pirateLine', 'trains', 'traders', 'liners', 'skiffs', 'ghost', 'cats', 'herds', 'sandfish', 'storms', 'finds']) s.unlockAlmanac(id, false)
      s.advance(1)
    }, kinds)
    await page.keyboard.press('KeyK') // (a first gesture)
    if (touch) await page.evaluate(() => window.__spike.openQuests?.()); else await page.keyboard.press('KeyQ')
    await page.waitForTimeout(600)
    for (const [i, tab] of ['log', 'almanac'].entries()) {
      await page.evaluate((k) => window.__spike.setBookTab?.(k), i + 1)
      await page.waitForTimeout(400)
      await page.screenshot({ path: shotPath(`screenshots/book-scroll-${label}-${tab}-top.png`) })
      const info = () => page.evaluate(() => { const q = window.__spike.quests(); return { first: q.first, limit: q.limit, sel: q.sel, marks: q.marks, rows: q.rows.length } })
      console.log('book-scroll', label, tab, 'top', JSON.stringify(await info()))
      if (touch) { const m = (await info()).marks; if (m) await page.touchscreen.tap(m.down.x + m.down.w / 2, m.down.y + m.down.h / 2) } else for (let k = 0; k < 12; k++) { await page.keyboard.press('ArrowDown', { delay: 40 }); await page.waitForTimeout(60) }
      await page.waitForTimeout(400)
      await page.screenshot({ path: shotPath(`screenshots/book-scroll-${label}-${tab}-scrolled.png`) })
      console.log('book-scroll', label, tab, 'scrolled', JSON.stringify(await info()))
    }
    await ctx.close()
  }
  console.log('book-scroll', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('hud')) { // Q328: the HUD layout at every target size: play (waypoint, a toast, minimap on), prompt (the dock 'cannot' reason / the hold prompt), docked + toast, cinematic + toast, paused, map; desktop 1280x720 / 1920x1080, touch 800x330 / 667x375 / 844x390 (the notch through ?insets): screenshots/hud-<size>-<state>.png only (not in the default list)
  const errors = []
  const SIZES = [['1280x720', { width: 1280, height: 720 }, ''], ['1920x1080', { width: 1920, height: 1080 }, ''], ['t800x330', { width: 800, height: 330 }, '&touch'], ['t667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47'], ['t844x390', { width: 844, height: 390 }, '&touch&insets=0,47,21,47']]
  const open = async (scene, viewport, query) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?${scene ? `scene=${scene}` : 'x=1'}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  for (const [label, viewport, query] of SIZES) {
    const touch = query.includes('touch')
    // play: free sailing, a waypoint, the minimap on (mid), a toast
    let page = await open('', viewport, query)
    await page.evaluate(() => { const s = window.__spike; s.exploreAll(500); s.setMinimap('mid', false); const p = s.shipPos(); s.setWaypoint(p.x + 300, p.z - 300); s.toast('Traveller rescued: crew of 4', 30); s.advance(1) })
    await page.waitForTimeout(1500)
    await page.screenshot({ timeout: 120000, path: shotPath(`screenshots/hud-${label}-play.png`) })
    // paused (Escape; touch: the pause menu through the same key)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    await page.screenshot({ timeout: 120000, path: shotPath(`screenshots/hud-${label}-paused.png`) })
    await page.keyboard.press('Escape')
    // the map
    await page.evaluate(() => window.__spike.showMap())
    await page.waitForTimeout(800)
    await page.screenshot({ timeout: 120000, path: shotPath(`screenshots/hud-${label}-map.png`) })
    await page.close()
    // prompt: the dock approach (hold to dock; touch: the DOCK button) and, wedged between the piers, the reason it cannot be used (text in the bottom band) + a toast
    page = await open('dock-approach', viewport, query)
    await page.evaluate(() => window.__spike.advance(1))
    await page.waitForTimeout(1500)
    await page.screenshot({ timeout: 120000, path: shotPath(`screenshots/hud-${label}-prompt.png`) })
    await page.evaluate(() => { window.__spike.teleport(-47.202489606602455, -158.0887521557055, 0.5235987755982988); window.__spike.toast('Arrived at Wanderingsands Harbor', 30); window.__spike.advance(1) })
    await page.waitForTimeout(1500)
    await page.screenshot({ timeout: 120000, path: shotPath(`screenshots/hud-${label}-reason.png`) })
    await page.close()
    // cinematic + toast: the docking scene (bars in)
    page = await open('dock-approach', viewport, query)
    await page.evaluate(() => { window.__spike.advance(1); window.__spike.dockNow(); window.__spike.toast('Arrived at Wanderingsands Harbor', 30) })
    await page.waitForFunction(() => window.__spike.dock().bars >= 1, null, { timeout: 90000 }).catch(() => {})
    await page.waitForTimeout(500)
    await page.screenshot({ timeout: 120000, path: shotPath(`screenshots/hud-${label}-cinematic.png`) })
    await page.close()
    // menu + toast: docked at the village
    page = await open('dock-menu', viewport, query)
    await page.evaluate(() => { window.__spike.advance(1); window.__spike.toast('Traveller is home: Wanderingsands Harbor 3/5', 30) })
    await page.waitForTimeout(1500)
    await page.screenshot({ timeout: 120000, path: shotPath(`screenshots/hud-${label}-menu.png`) })
    await page.close()
    console.log('hud', label, touch ? 'touch' : 'desktop')
  }
  console.log('hud', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('now-playing')) { // the music's title on the pause screen and the About panel (2026-11-16): a click starts the sound, then pause; desktop 1280x720 (+ About open), touch 800x330 and 844x390: screenshots/now-playing-*.png only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-844x390', { width: 844, height: 390 }, '&touch']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    // SHOT_TRACK=<stem>: the playlist starts on that piece instead (the first track's file name is swapped as the <audio> element loads it), to see a longer title
    if (process.env.SHOT_TRACK) await page.addInitScript((stem) => { const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'); Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...d, set(v) { d.set.call(this, String(v).replace(/reverie\.(ogg|m4a)$/, `${stem}.$1`)) } }) }, process.env.SHOT_TRACK)
    const tag = process.env.SHOT_TRACK ? `-${process.env.SHOT_TRACK}` : ''
    await page.goto(`${base}?shots${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.keyboard.press('KeyK') // (any key: the first gesture starts the sound; K does nothing in play)
    await page.waitForTimeout(1500)
    await page.keyboard.press('KeyP')
    await page.waitForTimeout(700)
    await page.screenshot({ path: shotPath(`screenshots/now-playing-${label}${tag}.png`) })
    if (label === 'desktop' && !tag) {
      await page.evaluate(() => { window.__spike.setTab(5); window.__spike.setMenu(2) }) // the About tab's text row (Q646; it was the Page row, Enter turned a page): Down scrolls it
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(500)
      await page.screenshot({ path: shotPath('screenshots/about-desktop.png') })
    }
    await page.close()
  }
  console.log('now-playing', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}

if (names.includes('menu-controls')) { // Q606: the Controls tab's diagram inside the desktop panel: pad (PlayStation, Xbox) and keys at 1280x720, pad at 1920x1080 and 1280x600, regular + debug: screenshots/menu-controls-*.png only (not in the default list)
  for (const [label, viewport, query] of [['ps-1280x720', { width: 1280, height: 720 }, '&pad=playstation'], ['xbox-1280x720', { width: 1280, height: 720 }, '&pad=xbox'], ['keys-1280x720', { width: 1280, height: 720 }, ''], ['ps-1920x1080', { width: 1920, height: 1080 }, '&pad=playstation'], ['ps-1280x600', { width: 1280, height: 600 }, '&pad=playstation']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    page.on('pageerror', (e) => console.log('menu-controls page error:', e.message))
    await page.goto(`${base}?x=1&nointro${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.keyboard.press('KeyP')
    await page.waitForTimeout(400)
    for (const panel of ['regular', 'debug']) {
      await page.evaluate((p) => { window.__spike.setTab(3); window.__spike.setPanel(p) }, panel)
      await page.waitForTimeout(350)
      await page.screenshot({ path: shotPath(`screenshots/menu-controls-${label}-${panel}.png`) })
    }
    await page.close()
  }
  console.log('menu-controls ok')
}

if (names.includes('menu-scroll')) { // Q596: the desktop Music tab's piece list scrolls (the Sound tab's before Q735) (1280x720 and 1280x600): the top, the middle (a piece mid-list selected), the bottom (the last piece + the credit): screenshots/menu-scroll-*.png only (not in the default list)
  for (const [label, viewport] of [['1280x720', { width: 1280, height: 720 }], ['1280x600', { width: 1280, height: 600 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?x=1`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.keyboard.press('KeyP')
    await page.waitForTimeout(400)
    await page.evaluate(() => window.__spike.setTab(2)) // (Q735: the Music tab)
    for (const [name, sel] of [['top', 0], ['bottom', 99], ['middle', 6]]) { // (bottom before middle: going back up from the end shows the minimal scroll)
      await page.evaluate((i) => window.__spike.setMenu(i), sel === 99 ? 11 : sel) // (11 = the last piece: All + 11 pieces, Q735)
      await page.waitForTimeout(350)
      await page.screenshot({ path: shotPath(`screenshots/menu-scroll-${label}-${name}.png`) })
    }
    await page.close()
  }
  console.log('menu-scroll ok')
}

if (names.includes('pause-tabs')) { // Q362: every tab of the pause menu, desktop 1280x720 with a pad picture (?pad=playstation) and with keys, touch 800x330 / 667x375 / 844x390; the Controls tab in both of its modes (regular / debug): screenshots/pause-tabs-<device>-<tab>[-debug].png only (not in the default list)
  const errors = []
  const TABS = ['game', 'sound', 'music', 'controls', 'display', 'about']
  for (const [label, viewport, query] of [['pad-1280x720', { width: 1280, height: 720 }, '&pad=playstation'], ['keys-1280x720', { width: 1280, height: 720 }, ''], ['pad-1920x1080', { width: 1920, height: 1080 }, '&pad=playstation'], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-667x375', { width: 667, height: 375 }, '&touch&perfreport'], ['touch-844x390', { width: 844, height: 390 }, '&touch'], ['xbox-1280x720', { width: 1280, height: 720 }, '&pad=xbox'], ['nintendo-1280x720', { width: 1280, height: 720 }, '&pad=nintendo'], ['short-667x300', { width: 667, height: 300 }, '&touch'], ['short-852x310', { width: 852, height: 310 }, '&touch'], ['short-740x320', { width: 740, height: 320 }, '&touch']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?x=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.keyboard.press('KeyP')
    await page.waitForTimeout(400)
    for (const [t, name] of TABS.entries()) {
      if ((label.startsWith('xbox') || label.startsWith('nintendo')) && name !== 'controls') continue // (those two only show the glyph callouts)
      if (label.startsWith('short') && name !== 'about') continue // (the short touch screens, 2 and 3 columns: only the About text needs checking)
      await page.evaluate((i) => { window.__spike.setTab(i); window.__spike.setPanel('regular'); window.__spike.setAboutTop(0) }, t)
      await page.waitForTimeout(350)
      await page.screenshot({ path: shotPath(`screenshots/pause-tabs-${label}-${name}.png`) })
      if (name === 'about' && (label === 'pad-1280x720' || label.startsWith('touch-800') || label.startsWith('touch-667') || label.startsWith('short'))) for (const [k, top] of [[2, 6], [3, 12], [4, 999]]) { // (Q646: the text scrolled down a little, further, and to its end (999 clamps to the last line))
        await page.evaluate((i) => { window.__spike.setMenu(2); window.__spike.setAboutTop(i) }, top) // (the text row focused: its frame)
        await page.waitForTimeout(250)
        await page.screenshot({ path: shotPath(`screenshots/pause-tabs-${label}-${name}-p${k}.png`) })
      }
      if (name === 'controls' && !query.includes('touch')) {
        await page.evaluate(() => window.__spike.setPanel('debug'))
        await page.waitForTimeout(350)
        await page.screenshot({ path: shotPath(`screenshots/pause-tabs-${label}-${name}-debug.png`) })
      }
    }
    await page.close()
  }
  console.log('pause-tabs', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('pause-device')) { // Q362: the Controls tab's Controller shown row: each choice drawn (a keyboard-only page, so Connected = the key list): screenshots/pause-device-<choice>.png only (not in the default list)
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?x=1`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.advance(1))
  await page.keyboard.press('KeyP')
  await page.waitForTimeout(400)
  for (const dev of ['connected', 'playstation', 'xbox', 'nintendo', 'keyboard']) {
    await page.evaluate((d) => { window.__spike.setTab(3); window.__spike.setPanel('regular'); window.__spike.setDevice(d); window.__spike.setMenu(3) }, dev)
    await page.waitForTimeout(350)
    await page.screenshot({ path: shotPath(`screenshots/pause-device-${dev}.png`) })
  }
  console.log('pause-device', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('menu-pause')) { // the pause menu skin (Q296 phase 6): desktop 1280x720 (keyboard) with the Quality, Sound and Music rows focused, then Reset armed (red); touch 800x330 and 844x390 (16 rows) and 667x375 (17 rows with the report row via ?perfreport) with Quality focused and Reset armed: screenshots/menu-pause-*.png only (not in the default list)
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-667x375', { width: 667, height: 375 }, '&touch&perfreport'], ['touch-844x390', { width: 844, height: 390 }, '&touch']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=rim${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.keyboard.press('KeyP')
    await page.waitForTimeout(400)
    await page.evaluate(() => { window.__spike.setTab(4); window.__spike.setMenu(4) }) // Quality (Display tab)
    await page.waitForTimeout(500)
    await page.screenshot({ path: shotPath(`screenshots/menu-pause-${label}.png`) })
    await page.evaluate(() => { window.__spike.setTab(1); window.__spike.setMenu(0) }) // Sound (Sound tab)
    await page.waitForTimeout(400)
    await page.screenshot({ path: shotPath(`screenshots/menu-pause-${label}-sound.png`) })
    await page.evaluate(() => window.__spike.setMenu(1)) // Music (Q333)
    await page.waitForTimeout(400)
    await page.screenshot({ path: shotPath(`screenshots/menu-pause-${label}-music.png`) })
    await page.evaluate(() => { window.__spike.setTab(0); window.__spike.setMenu(window.__spike.menuIndexOf('channel'), true) }) // the Version row (the press-twice row since Q668), armed: red (file name kept: -reset)
    await page.waitForTimeout(500)
    await page.screenshot({ path: shotPath(`screenshots/menu-pause-${label}-reset.png`) })
    await page.close()
  }
  console.log('menu-pause', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('dock-cannot')) { // the dock cannot be used from here (wedged between the piers) and, for contrast, can: the HUD says why, no 'Hold to dock' (Pavel 2026-11-15): screenshots/dock-cannot.png, dock-can.png
  const open = async (scene) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  const p = await open('dock-approach')
  await p.evaluate(() => window.__spike.advance(1))
  await p.waitForTimeout(1500)
  console.log('dock can', JSON.stringify(await p.evaluate(() => window.__spike.dock().offer)))
  await p.screenshot({ path: shotPath('screenshots/dock-can.png') })
  await p.evaluate(() => window.__spike.teleport(-47.202489606602455, -158.0887521557055, 0.5235987755982988))
  await p.evaluate(() => window.__spike.advance(1))
  await p.waitForTimeout(1500)
  console.log('dock cannot', JSON.stringify(await p.evaluate(() => window.__spike.dock().offer)))
  await p.screenshot({ path: shotPath('screenshots/dock-cannot.png') })
  await p.close()
}
if (names.includes('dock')) { // auto-dock (Q302): the prompt, the hold ring, the docking scene (two frames), the village menu, the leaving scene, and the touch prompt and menu: screenshots/dock-*.png, undock-cinematic.png
  const errors = []
  const open = async (scene, viewport = { width: 1280, height: 720 }, query = '') => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  const state = (page) => page.evaluate(() => { const d = window.__spike.dock(); return { phase: d.phase, hold: d.hold, bars: d.bars, leg: d.leg, s: d.s, v: d.v, offer: d.offer, interact: d.interact } })
  const page = await open('dock-approach')
  await page.evaluate(() => window.__spike.advance(1))
  await page.waitForTimeout(1500)
  console.log('dock prompt', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/dock-prompt.png') })
  await page.keyboard.down('KeyE') // hold Interact (the real route: a key held)
  await page.waitForFunction(() => window.__spike.dock().hold > 0.9, null, { timeout: 60000 })
  console.log('dock hold', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/dock-hold.png') })
  await page.waitForFunction(() => window.__spike.dock().phase === 'docking', null, { timeout: 60000 })
  await page.keyboard.up('KeyE')
  await page.waitForFunction(() => window.__spike.dock().bars >= 1 && (window.__spike.dock().s ?? 0) > 6, null, { timeout: 90000 })
  console.log('dock cinematic a', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/dock-cinematic-a.png') })
  const until = async (pg, pred, step = 0.5) => { for (let i = 0; i < 400; i++) { const d = await pg.evaluate(() => { window.__spike.advance(0.5); return window.__spike.dock() }); if (pred(d)) return d } throw new Error('never') } // (fast-forwards the sim without drawing: headless rendering is slow)
  await until(page, (d) => d.leg === 1 && d.s > 10)
  await page.waitForTimeout(3000)
  console.log('dock cinematic b (straight run in, bow first)', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/dock-cinematic-b.png') })
  await until(page, (d) => d.phase === 'docked')
  await page.waitForTimeout(3500)
  console.log('dock docked', JSON.stringify(await state(page)), JSON.stringify(await page.evaluate(() => window.__spike.talk())))
  await page.screenshot({ path: shotPath('screenshots/dock-welcome.png') }) // (Q470: the mayor's welcome opens after the docking scene)
  for (let i = 0; i < 6 && (await page.evaluate(() => window.__spike.talk())); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(250) } // (Cross: finish line, next line, ... reply, done)
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath('screenshots/dock-menu.png') })
  for (let k = 0; k < 6 && (await page.evaluate(() => window.__spike.visit().focus)) !== 'undock'; k++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150) } // (Q583: Set sail is the top screen's last row; Circle does nothing there)
  await page.keyboard.down('Enter')
  await page.waitForFunction(() => window.__spike.dock().phase === 'undocking', null, { timeout: 60000 }); await page.keyboard.up('Enter')
  await until(page, (d) => d.phase === 'undocking' && d.s > 8)
  await page.waitForTimeout(3000)
  console.log('undock', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/undock-cinematic.png') })
  await until(page, (d) => d.phase === 'idle')
  await page.waitForTimeout(1500)
  console.log('after undock', JSON.stringify(await page.evaluate(() => window.__spike.dock().sim)))
  await page.close()
  for (const [scene, file] of [['dock-menu', 'dock-menu-scene'], ['dock-home', 'dock-home'], ['dock-approach-busy', 'dock-approach-busy']]) {
    const p = await open(scene)
    await p.evaluate(() => window.__spike.advance(1))
    await p.waitForTimeout(1500)
    console.log(scene, JSON.stringify(await state(p)))
    await p.screenshot({ path: shotPath(`screenshots/${file}.png`) })
    if (scene === 'dock-home') {
      await p.evaluate(() => window.__spike.dockNow())
      await until(p, (d) => d.bars >= 1 && d.s > 6)
      await p.waitForTimeout(3000)
      await p.screenshot({ path: shotPath('screenshots/dock-home-cinematic.png') })
    }
    await p.close()
  }
  const touch = await open('dock-approach', { width: 800, height: 330 }, '&touch')
  await touch.evaluate(() => window.__spike.advance(1))
  await touch.waitForTimeout(2000)
  await touch.screenshot({ path: shotPath('screenshots/dock-touch-prompt.png') })
  await touch.close()
  const touchMenu = await open('dock-menu', { width: 800, height: 330 }, '&touch')
  await touchMenu.evaluate(() => window.__spike.advance(1))
  await touchMenu.waitForTimeout(2000)
  await touchMenu.screenshot({ path: shotPath('screenshots/dock-touch-menu.png') })
  await touchMenu.close()
  console.log('dock', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('talk')) { // Q469 / Q470: the conversation (the mayor's welcome after docking): typing, a finished line, the reply, Circle (all the text at once), and the village menu after it; desktop (keyboard and PlayStation footer) and touch 800x330 (taps): screenshots/talk-*.png
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['pad', { width: 1280, height: 720 }, '&pad=playstation'], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const open = async () => {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
      page.on('pageerror', (e) => errors.push(e.message))
      await page.addInitScript(() => { navigator.getGamepads = () => [] })
      await page.goto(`${base}?scene=talk-welcome${query}`)
      await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
      return page
    }
    const talk = (page) => page.evaluate(() => window.__spike.talk())
    const confirm = async (page) => { if (label === 'touch') await page.mouse.click(viewport.width / 2, viewport.height * 0.7); else await page.keyboard.press('Enter'); await page.waitForTimeout(350) }
    let page = await open()
    await page.waitForFunction(() => { const t = window.__spike.talk(); return t && t.shown >= 14 }, null, { timeout: 60000 })
    await page.screenshot({ path: shotPath(`screenshots/talk-typing-${label}.png`) })
    console.log('talk typing', label, JSON.stringify(await talk(page)))
    await confirm(page) // Cross: finish the line (a second press would go on)
    await page.waitForFunction(() => window.__spike.talk()?.phase === 'read', null, { timeout: 20000 })
    await page.waitForTimeout(600)
    await page.screenshot({ path: shotPath(`screenshots/talk-read-${label}.png`) })
    console.log('talk read', label, JSON.stringify(await talk(page)))
    await confirm(page); await confirm(page) // next line, finish it
    await page.waitForTimeout(400)
    await confirm(page) // the reply
    await page.waitForTimeout(600)
    await page.screenshot({ path: shotPath(`screenshots/talk-reply-${label}.png`) })
    console.log('talk reply', label, JSON.stringify(await talk(page)))
    await confirm(page) // the reply is chosen: the village menu
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath(`screenshots/talk-menu-${label}.png`) })
    console.log('talk done', label, JSON.stringify(await talk(page)), JSON.stringify(await page.evaluate(() => window.__spike.dock().phase)))
    await page.close()
    if (label !== 'pad') { // Circle: all the text at once (never the reply)
      page = await open()
      await page.waitForFunction(() => window.__spike.talk()?.shown >= 3, null, { timeout: 60000 })
      await page.keyboard.press('Backspace')
      await page.waitForTimeout(700)
      await page.screenshot({ path: shotPath(`screenshots/talk-all-${label}.png`) })
      console.log('talk circle', label, JSON.stringify(await talk(page)))
      await page.close()
    }
  }
  console.log('talk', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('talk-choices')) { // Q591 slice 8: a conversation with several replies (the dev test talk): the reply list (Q679: replies are a press), the next node's two replies, then Goodbye ends it; desktop (keys), pad (PlayStation glyphs) and touch 800x330 (a tap): screenshots/talk-choices-<ask|more>-<label>.png
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['pad', { width: 1280, height: 720 }, '&pad=playstation'], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const touch = label === 'touch'
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=talk-choices${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    const talk = () => page.evaluate(() => window.__spike.talk())
    const confirm = async () => { if (touch) await page.mouse.click(viewport.width / 2, viewport.height * 0.6); else await page.keyboard.press('Enter'); await page.waitForTimeout(350) }
    for (let i = 0; i < 10 && (await talk())?.phase !== 'choose'; i++) await confirm()
    await page.waitForTimeout(500)
    await page.screenshot({ path: shotPath(`screenshots/talk-choices-ask-${label}.png`) })
    console.log('choices ask', label, JSON.stringify(await talk()))
    // press the first reply (Tell me more; Q679: a PRESS reply, chosen at once, no ring): keys = Enter down, touch = a finger down on it. (The greyed hold:true 'pay' reply never fills, so there is no ring shot.)
    const r0 = await page.evaluate(() => window.__spike.talkReplyRect(0))
    if (touch) { await page.mouse.move(r0.x + r0.w / 2, r0.y + r0.h / 2); await page.mouse.down() } else await page.keyboard.down('Enter')
    await page.waitForFunction(() => window.__spike.talk()?.node === 'more', null, { timeout: 20000 })
    if (touch) await page.mouse.up(); else await page.keyboard.up('Enter')
    for (let i = 0; i < 10 && (await talk())?.phase !== 'choose'; i++) await confirm()
    await page.waitForTimeout(500)
    await page.screenshot({ path: shotPath(`screenshots/talk-choices-more-${label}.png`) })
    console.log('choices more', label, JSON.stringify(await talk()))
    // Goodbye (the second reply; a press): Down, then press it
    const r1 = await page.evaluate(() => window.__spike.talkReplyRect(1))
    if (touch) { await page.mouse.move(r1.x + r1.w / 2, r1.y + r1.h / 2); await page.mouse.down() } else { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200); await page.keyboard.down('Enter') }
    await page.waitForFunction(() => window.__spike.talk() === null, null, { timeout: 20000 })
    if (touch) await page.mouse.up(); else await page.keyboard.up('Enter')
    console.log('choices done', label, JSON.stringify(await talk()), JSON.stringify(await page.evaluate(() => window.__spike.visit().screen)))
    await page.close()
  }
  console.log('talk-choices', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('dial')) { // Q471 / Q472 / Q583 / Q679: the village list (top, Harbour master by a press, Repair held with the ring filling, the Harbour master, the Mayor's news), the shout list and the homecoming at the dock (welcome, landing, reward conversation); desktop (keyboard), pad (PlayStation glyphs, the same keys) and touch 800x330 (press and hold): screenshots/dial-*.png
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['pad', { width: 1280, height: 720 }, '&pad=playstation'], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const touch = label === 'touch'
    const open = async (scene) => {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('framenavigated', (f) => console.log('NAV', label, f.url().slice(-60)))
      await page.addInitScript(() => { navigator.getGamepads = () => [] })
      await page.goto(`${base}?scene=${scene}${query}`)
      await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
      await page.evaluate(() => window.__spike.advance(1))
      await page.waitForTimeout(touch ? 1800 : 1200)
      return page
    }
    const visit = (page) => page.evaluate(() => window.__spike.visit())
    // Holds a row of the list (Q583): keyboard / pad: ArrowDown until the row is focused, then Enter down; touch: a finger / the mouse down on that row. `lift` lets go.
    const press = async (page, id) => {
      if (touch) { const i = (await visit(page)).choices.findIndex((c) => c.id === id); const r = await page.evaluate((k) => window.__spike.visitRowRect(k), i); await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2); await page.mouse.down(); return }
      for (let k = 0; k < 6 && (await visit(page)).focus !== id; k++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150) }
      await page.keyboard.down('Enter')
    }
    const lift = async (page) => { if (touch) await page.mouse.up(); else await page.keyboard.up('Enter') }
    // (headless rendering is slow: the sim does not keep real time, so every wait is on the game's own state, never on milliseconds)
    const holdUntil = async (page, id, pred, arg) => { await press(page, id); await page.waitForFunction(pred, arg, { timeout: 120000, polling: 50 }); await lift(page) }
    let page = await open('village-harbour')
    await page.screenshot({ path: shotPath(`screenshots/dial-top-${label}.png`) })
    console.log('dial top', label, JSON.stringify(await visit(page)))
    await press(page, 'harbour'); await page.waitForFunction(() => window.__spike.visit().screen === 'harbour', null, { timeout: 120000, polling: 50 }) // (Q679: a PRESS row: chosen as Cross goes down)
    await lift(page); await page.waitForTimeout(800)
    console.log('dial harbour', label, JSON.stringify(await visit(page)))
    await page.screenshot({ path: shotPath(`screenshots/dial-harbour-${label}.png`) })
    await page.evaluate(() => { window.__spike.setHull(5); window.__spike.earn('bounty', 100) }); await page.waitForTimeout(300) // (a damaged hull, so Repair can be held)
    await press(page, 'repair'); await page.waitForFunction(() => window.__spike.visit().progress >= 0.35, null, { timeout: 120000, polling: 30 }) // (Repair costs coins: still HELD, the ring fills)
    await page.screenshot({ path: shotPath(`screenshots/dial-hold-${label}.png`) })
    console.log('dial hold', label, JSON.stringify(await visit(page)))
    await lift(page) // (early release: the Repair choice is not picked)
    await page.waitForTimeout(500)
    console.log('dial early release', label, JSON.stringify(await page.evaluate(() => { const v = window.__spike.visit(); return { screen: v.screen, hull: window.__spike.dock().phase } })))
    await press(page, 'back'); await page.waitForFunction(() => window.__spike.visit().screen === 'top', null, { timeout: 60000 }); await lift(page) // (Q591: Circle does nothing; Q679: Back is a press row)
    await page.waitForTimeout(400)
    if (label !== 'pad') {
      await press(page, 'mayor'); await page.waitForFunction(() => window.__spike.visit().screen === 'mayor', null, { timeout: 120000, polling: 50 }); await lift(page); await page.waitForTimeout(800)
      await page.screenshot({ path: shotPath(`screenshots/dial-mayor-${label}.png`) }); console.log('dial mayor', label, JSON.stringify(await visit(page)))
    }
    await page.close()
    // the shout form
    page = await browser.newPage({ viewport, deviceScaleFactor: 1 }) // (free sailing: a test scene's world has every dock built, so no village shouts)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?seed=1${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.__spike.exploreAll(6000))
    console.log('dial shout start', label, await page.evaluate(() => window.__spike.sceneNow('shout', 1)))
    await page.waitForFunction(() => { const v = window.__spike.visit(); return v.dialUp }, null, { timeout: 180000, polling: 100 })
    await page.waitForTimeout(500)
    console.log('dial shout', label, JSON.stringify(await visit(page)))
    await page.screenshot({ path: shotPath(`screenshots/dial-shout-${label}.png`) })
    await page.close()
    // the homecoming at the dock (Q549): the 'back home' message first, then the welcome, then the dial
    page = await open('homecoming-dock')
    const confirm = async () => { if (touch) await page.mouse.click(viewport.width / 2, viewport.height * 0.7); else await page.keyboard.press('Enter'); await page.waitForTimeout(350) }
    await page.waitForFunction(() => window.__spike.visit().talk === 'homeBack', null, { timeout: 30000 })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath(`screenshots/dial-reward-${label}.png`) })
    console.log('dial home message', label, JSON.stringify(await visit(page)))
    for (let i = 0; i < 12 && (await visit(page)).talk; i++) await confirm() // (the message, then the welcome)
    await page.waitForTimeout(800)
    console.log('dial after talks', label, JSON.stringify(await visit(page)))
    await page.screenshot({ path: shotPath(`screenshots/dial-after-${label}.png`) })
    await page.close()
  }
  console.log('dial', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('timber')) { // Q473: timber from felled trees and lumber logs: the sailboat through the palm grove (timber aboard), into the forest edge (trees fall, timber then logs), with a full hold (logs on the ground) and picking a log up again; screenshots/timber-*.png
  const errors = []
  for (const [name, adv, view, label] of [['timber-palms', 9, [0.5, 0.35, 28], 'palms'], ['timber-forest', 5, [2.7, 0.55, 30], 'forest'], ['timber-full', 5, [2.7, 0.55, 30], 'full']]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${name}&auto`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate((a) => window.__spike.advance(a), adv)
    await page.evaluate((v) => window.__spike.view(...v), view)
    await page.waitForTimeout(2500)
    console.log(name, JSON.stringify(await page.evaluate(() => window.__spike.timber())))
    await page.screenshot({ path: shotPath(`screenshots/timber-${label}.png`) })
    if (name === 'timber-full') { // sail back over a log with room: it is picked up (a toast, the log is gone)
      const before = await page.evaluate(() => window.__spike.timber())
      const l = before.logs[0]
      if (l) {
        await page.evaluate((p) => { window.__spike.setTimber(0); window.__spike.teleport(p.x, p.z, 0); window.__spike.advance(0.5) }, l)
        await page.waitForTimeout(1200)
        console.log('timber-pickup', JSON.stringify(await page.evaluate(() => window.__spike.timber())))
        await page.screenshot({ path: shotPath('screenshots/timber-pickup.png') })
      }
    }
    await page.close()
  }
  console.log('timber', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('train-ride')) { // Q597: riding a train: Ride along held in the train menu, the coupling, riding at the end of the express (the world runs: two frames), the hold-to-leave ring, the leaving; desktop keys, then the ride scene on a PlayStation pad and on touch 800x330 (the LEAVE button): screenshots/train-ride-*.png
  const errors = []
  const open = async (scene, viewport = { width: 1280, height: 720 }, query = '') => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  const state = (page) => page.evaluate(() => { const d = window.__spike.trainDock(); return { phase: d.phase, slot: d.slot, ride: d.ride, hold: +d.hold.toFixed(2), bars: +d.bars.toFixed(2), t: d.t && +d.t.toFixed(2), frozen: d.frozen, sim: { x: Math.round(d.sim.x), z: Math.round(d.sim.z), v: +Math.hypot(d.sim.vx, d.sim.vz).toFixed(1) } } })
  const until = async (pg, pred) => { for (let i = 0; i < 400; i++) { const d = await pg.evaluate(() => { window.__spike.advance(0.25); return window.__spike.trainDock() }); if (pred(d)) return d } throw new Error('never') }
  let page = await open('train-dock-menu')
  await page.waitForTimeout(2500)
  console.log('ride menu', JSON.stringify(await page.evaluate(() => window.__spike.trainDock().list)))
  await page.screenshot({ path: shotPath('screenshots/train-ride-menu.png') })
  await page.keyboard.down('Enter') // HOLD Enter on Ride along (the row the menu opens on)
  await page.waitForFunction(() => window.__spike.trainDock().phase === 'coupling', null, { timeout: 120000, polling: 50 })
  await page.waitForTimeout(1500)
  console.log('ride coupling', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-ride-coupling.png') })
  await until(page, (d) => d.phase === 'riding')
  await page.keyboard.up('Enter')
  await page.waitForTimeout(2000)
  console.log('ride riding a', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-ride-riding-a.png') })
  await page.evaluate(() => window.__spike.advance(8))
  await page.mouse.move(640, 300); await page.mouse.down(); await page.mouse.move(900, 280, { steps: 8 }); await page.mouse.up() // (the player's camera: a mouse drag orbits)
  await page.waitForTimeout(2000)
  console.log('ride riding b', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-ride-riding-b.png') })
  await page.keyboard.down('KeyE') // hold Interact to leave
  await page.waitForFunction(() => window.__spike.trainDock().hold > 0.9, null, { timeout: 60000 })
  await page.screenshot({ path: shotPath('screenshots/train-ride-leave-hold.png') })
  await page.waitForFunction(() => window.__spike.trainDock().phase === 'uncoupling', null, { timeout: 60000 })
  await page.keyboard.up('KeyE')
  await page.waitForTimeout(900)
  console.log('ride leaving', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-ride-leaving.png') })
  await until(page, (d) => d.phase === 'idle')
  await page.waitForTimeout(800)
  console.log('ride left', JSON.stringify(await state(page)))
  await page.close()
  for (const [label, viewport, query] of [['pad', { width: 1280, height: 720 }, '&pad=playstation'], ['touch', { width: 800, height: 330 }, '&touch']]) {
    page = await open('train-ride', viewport, query)
    await page.evaluate(() => window.__spike.advance(2))
    await page.waitForTimeout(2500)
    console.log('ride scene', label, JSON.stringify(await state(page)))
    await page.screenshot({ path: shotPath(`screenshots/train-ride-scene-${label}.png`) })
    await page.close()
  }
  console.log('train-ride', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('train-look')) { // Q630: look around while riding a train (src/sim/lookAround.ts): the riding prompt's Circle / Backspace hold ring half full, the BOAT view (looking back along the track), the TUG view (ahead down the track), trackside (Q652: the aerial camera at once, then the ground shots), the pause menu and back in the same view; desktop keys, a PlayStation pad and touch 800x330 (VIEW button, < >): screenshots/train-look-*.png (not in the default list)
  const errors = []
  const open = async (scene, viewport = { width: 1280, height: 720 }, query = '') => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  const lk = (page) => page.evaluate(() => { const l = window.__spike.lookState(); const r = (v) => v === undefined ? v : +v.toFixed(2); return { on: l.on, view: l.view, yaw: r(l.yaw), cutT: r(l.cutT), bars: r(l.bars), eye: l.eye && { x: r(l.eye.x), y: r(l.eye.y), z: r(l.eye.z) }, ground: r(l.ground) } })
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, '&vessel=sailboat'], ['pad', { width: 1280, height: 720 }, '&vessel=sailboat&pad=playstation'], ['touch', { width: 800, height: 330 }, '&vessel=sailboat&touch'], ['ship', { width: 1280, height: 720 }, '&vessel=ship'], ['shipSmall', { width: 1280, height: 720 }, '&vessel=shipSmall'], ['shipLarge', { width: 1280, height: 720 }, '&vessel=shipLarge']]) { // (the sailboat is what every game sails; the sand ships are tier tests)
    const page = await open('train-ride', viewport, query)
    await page.evaluate(() => window.__spike.advance(2))
    await page.waitForTimeout(2500)
    if (label === 'desktop' || label === 'pad') { // the hold: Backspace down a moment = the ring part full
      await page.keyboard.down('Backspace'); await page.evaluate(() => window.__spike.lookHoldSet(-0.1)) // (a headless page runs ~17 fps: a negative start keeps the ring about half full when the picture is taken)
      await page.screenshot({ path: shotPath(`screenshots/train-look-${label}-hold.png`) })
      console.log('look hold ring', label, JSON.stringify(await page.evaluate(() => window.__spike.lookState().hold)))
      await page.waitForFunction(() => window.__spike.lookState().on, null, { timeout: 20000, polling: 50 }) // (the real hold goes in)
      await page.keyboard.up('Backspace')
      console.log('look hold in', label, JSON.stringify(await lk(page)))
      await page.evaluate(() => window.__spike.lookOff())
    }
    console.log('look now boat', label, await page.evaluate(() => window.__spike.lookNow(0)))
    await page.waitForTimeout(1600)
    await page.screenshot({ path: shotPath(`screenshots/train-look-${label}-boat.png`) })
    console.log('look boat', label, JSON.stringify(await lk(page)))
    if (label.startsWith('ship')) { await page.close(); continue } // (the sand ships: the boat view only)
    await page.waitForTimeout(3000)
    await page.screenshot({ path: shotPath(`screenshots/train-look-${label}-boat-hint.png`) }) // (after the name's seconds: the hint line)
    await page.evaluate(() => window.__spike.lookNow(1))
    await page.waitForTimeout(1600)
    await page.screenshot({ path: shotPath(`screenshots/train-look-${label}-tug.png`) })
    console.log('look tug', label, JSON.stringify(await lk(page)))
    if (label === 'desktop' || label === 'touch') { // Q630 slice 2: the trackside shots: a shot early, the same shot a few seconds of game later (the camera stands still and pans to follow the train), then the cut to the next shot
      await page.evaluate(() => window.__spike.lookNow(2))
      await page.waitForTimeout(800) // Q652: at once, the aerial camera (no ground shot planned yet)
      await page.screenshot({ path: shotPath(`screenshots/train-look-${label}-trackside-aerial.png`) })
      console.log('look trackside aerial', label, JSON.stringify(await lk(page)), JSON.stringify(await page.evaluate(() => window.__spike.lookState().aerial)))
      await page.waitForFunction(() => window.__spike.lookState().shot, null, { timeout: 60000, polling: 200 })
      await page.waitForTimeout(2500)
      await page.screenshot({ path: shotPath(`screenshots/train-look-${label}-trackside-a.png`) })
      const a = await lk(page); console.log('look trackside a', label, JSON.stringify(a), JSON.stringify(await page.evaluate(() => window.__spike.lookState().shot)))
      const foot = await page.evaluate(() => window.__spike.lookState().shot.foot[0])
      await page.waitForFunction((f) => { const s = window.__spike.lookState().shot; return s && s.age > 6 || !s || s.foot[0] !== f }, foot, { timeout: 120000, polling: 200 })
      await page.screenshot({ path: shotPath(`screenshots/train-look-${label}-trackside-b.png`) })
      console.log('look trackside b', label, JSON.stringify(await lk(page)), JSON.stringify(await page.evaluate(() => window.__spike.lookState().shot)))
      if (label === 'desktop') {
        await page.waitForFunction((f) => { const s = window.__spike.lookState().shot; return s && s.foot[0] !== f && s.age < 1.5 }, foot, { timeout: 180000, polling: 100 })
        await page.screenshot({ path: shotPath('screenshots/train-look-desktop-trackside-cut.png') })
        console.log('look trackside cut', JSON.stringify(await page.evaluate(() => window.__spike.lookState().shot)))
      }
    }
    if (label === 'desktop') { // the pause menu keeps the view: it comes back in the same view when it closes (the Circle / Backspace that resumed must be let go first)
      await page.keyboard.press('KeyP'); await page.waitForTimeout(700)
      await page.screenshot({ path: shotPath('screenshots/train-look-desktop-paused.png') })
      await page.keyboard.press('KeyP'); await page.waitForTimeout(1200)
      await page.screenshot({ path: shotPath('screenshots/train-look-desktop-resumed.png') })
      console.log('look resumed', JSON.stringify(await lk(page)))
      await page.keyboard.press('ArrowUp'); await page.waitForTimeout(800) // the D-pad up / Up arrow steps to the previous view (the tug: the view before trackside)
      console.log('look arrow up', JSON.stringify(await lk(page)))
    }
    await page.close()
  }
  console.log('train-look', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('train-catch')) { // Q639: catching up with a BUSY train (scene train-dock-busy: the village runner is out to it): the prompt with the hold ring half full (desktop keys, a PlayStation pad, touch 800x330 with its CATCH button), the chase (2 s behind the train, bars + caption), the black while the world runs (the hidden lapse), the cut to the approach and the train menu: screenshots/<date>-train-catch-*.png
  const errors = []
  const open = async (scene, viewport = { width: 1280, height: 720 }, query = '') => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  const st = (page) => page.evaluate(() => { const d = window.__spike.trainDock(); return { phase: d.phase, car: d.car, hold: +d.hold.toFixed(2), bars: +d.bars.toFixed(2), t: d.t && +d.t.toFixed(2), catch: d.catch, black: +(d.black ?? 0).toFixed(2), offer: d.offer && d.offer.state + '/' + d.offer.why } })
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['pad', { width: 1280, height: 720 }, '&pad=playstation'], ['touch', { width: 800, height: 330 }, '&touch']]) {
    const page = await open('train-dock-busy', viewport, query)
    await page.evaluate(() => { window.__spike.advance(1); window.__spike.trainPilotOn(true); window.__spike.advance(0.5) })
    await page.waitForTimeout(1500)
    console.log('catch prompt', label, JSON.stringify(await st(page)))
    await page.screenshot({ path: shotPath(`screenshots/train-catch-${label}-prompt.png`) })
    if (label !== 'touch') {
      await page.keyboard.down('KeyE')
      await page.waitForFunction(() => window.__spike.trainDock().hold > 0.9, null, { timeout: 60000, polling: 1000 })
      await page.screenshot({ path: shotPath(`screenshots/train-catch-${label}-hold.png`) })
      console.log('catch hold', label, JSON.stringify(await st(page)))
    }
    if (label === 'desktop' || label === 'pad') {
      await page.waitForFunction(() => { const d = window.__spike.trainDock(); return d.phase === 'catchup' && d.t > 1 }, null, { timeout: 90000, polling: 1000 })
      await page.screenshot({ path: shotPath(`screenshots/train-catch-${label}-chase.png`) })
      console.log('catch chase', label, JSON.stringify(await st(page)))
      await page.waitForFunction(() => window.__spike.trainDock().black > 0.9, null, { timeout: 90000, polling: 100 }).catch(() => {})
      await page.screenshot({ path: shotPath(`screenshots/train-catch-${label}-black.png`) })
      console.log('catch black', label, JSON.stringify(await st(page)))
      await page.waitForFunction(() => window.__spike.trainDock().phase === 'approach', null, { timeout: 90000, polling: 100 })
      await page.keyboard.up('KeyE')
      await page.waitForTimeout(500)
      await page.screenshot({ path: shotPath(`screenshots/train-catch-${label}-approach.png`) })
      console.log('catch approach', label, JSON.stringify(await st(page)))
      await page.waitForFunction(() => window.__spike.trainDock().phase === 'locked', null, { timeout: 90000, polling: 100 })
      await page.waitForTimeout(1500)
      await page.screenshot({ path: shotPath(`screenshots/train-catch-${label}-menu.png`) })
      console.log('catch menu', label, JSON.stringify(await st(page)))
    }
    await page.close()
  }
  console.log('train-catch', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('train-dock')) { // locking onto a train (Q312): the prompt (and the match reason), the hold ring, the approach (two frames), the train menu (desktop, the freight, touch 800x330), the frozen world, the touch prompt and the undocking: screenshots/train-dock-*.png (not in the default list)
  const errors = []
  const open = async (scene, viewport = { width: 1280, height: 720 }, query = '') => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  const state = (page) => page.evaluate(() => { const d = window.__spike.dock && window.__spike.trainDock(); return { phase: d.phase, car: d.car, side: d.side, hold: +d.hold.toFixed(2), bars: +d.bars.toFixed(2), t: d.t && +d.t.toFixed(2), T: d.T, frozen: d.frozen, offer: d.offer && d.offer.state, cam: d.cam, sim: d.sim } })
  const until = async (pg, pred) => { for (let i = 0; i < 400; i++) { const d = await pg.evaluate(() => { window.__spike.advance(0.25); return window.__spike.trainDock() }); if (pred(d)) return d } throw new Error('never') } // (fast-forwards the sim without drawing)
  const page = await open('train-dock-approach')
  await page.evaluate(() => window.__spike.advance(1))
  console.log('pilot', await page.evaluate(() => window.__spike.trainPilotOn(true)))
  await page.evaluate(() => window.__spike.advance(0.5))
  await page.waitForTimeout(1500)
  console.log('train prompt', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-dock-prompt.png') })
  await page.keyboard.down('KeyE') // hold Interact (the real route: a key held)
  await page.waitForFunction(() => window.__spike.trainDock().hold > 0.9, null, { timeout: 60000 })
  console.log('train hold', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-dock-hold.png') })
  await page.waitForFunction(() => window.__spike.trainDock().phase === 'approach', null, { timeout: 60000 })
  await page.keyboard.up('KeyE')
  await page.waitForFunction(() => { const d = window.__spike.trainDock(); return d.bars >= 1 && d.t > 0.6 }, null, { timeout: 90000 })
  console.log('train approach a', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-dock-approach-a.png') })
  await until(page, (d) => d.phase !== 'approach' || d.t > d.T - 1)
  await page.waitForTimeout(1200)
  console.log('train approach b', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-dock-approach-b.png') })
  await until(page, (d) => d.phase === 'locked')
  await page.waitForTimeout(2500)
  const t0 = await page.evaluate(() => JSON.stringify(window.__spike.trains().trains))
  await page.waitForTimeout(1500)
  const t1 = await page.evaluate(() => JSON.stringify(window.__spike.trains().trains))
  console.log('train locked', JSON.stringify(await state(page)), 'world frozen (trains did not move):', t0 === t1)
  await page.screenshot({ path: shotPath('screenshots/train-dock-menu.png') })
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(200) // (Q597: the menu opens on Ride along; Up wraps to Undock, the last row)
  await page.keyboard.down('Enter') // Q584: the train menu is a hold list; HOLD Enter on Undock until the undocking starts
  await page.waitForFunction(() => window.__spike.trainDock().phase !== 'locked', null, { timeout: 120000, polling: 50 })
  await page.keyboard.up('Enter')
  await until(page, (d) => d.phase === 'undocking' && d.t > 1.2)
  await page.waitForTimeout(1200)
  console.log('train undock', JSON.stringify(await state(page)))
  await page.screenshot({ path: shotPath('screenshots/train-dock-undock.png') })
  await until(page, (d) => d.phase === 'idle')
  console.log('after undock', JSON.stringify(await state(page)))
  await page.close()
  const match = await open('train-dock-approach')
  await match.evaluate(() => window.__spike.advance(3)) // no throttle: the ship slows down, the prompt says to match the train
  await match.waitForTimeout(1500)
  console.log('train match', JSON.stringify(await state(match)))
  await match.screenshot({ path: shotPath('screenshots/train-dock-match.png') })
  await match.close()
  const fr = await open('train-dock-freight')
  await fr.evaluate(() => { window.__spike.advance(0.5); window.__spike.trainLockNow() })
  await fr.waitForTimeout(2500)
  console.log('freight menu', JSON.stringify(await state(fr)))
  await fr.screenshot({ path: shotPath('screenshots/train-dock-menu-freight.png') })
  await fr.close()
  const touchMenu = await open('train-dock-menu', { width: 800, height: 330 }, '&touch')
  await touchMenu.evaluate(() => window.__spike.advance(1))
  await touchMenu.waitForTimeout(2500)
  await touchMenu.screenshot({ path: shotPath('screenshots/train-dock-touch-menu.png') })
  await touchMenu.close()
  const touch = await open('train-dock-approach', { width: 800, height: 330 }, '&touch')
  await touch.evaluate(() => { window.__spike.advance(1); window.__spike.trainPilotOn(true); window.__spike.advance(0.5) })
  await touch.waitForTimeout(2500)
  console.log('touch prompt', JSON.stringify(await state(touch)))
  await touch.screenshot({ path: shotPath('screenshots/train-dock-touch-prompt.png') })
  await touch.close()
  console.log('train-dock', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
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
  await page.screenshot({ path: shotPath('screenshots/rift-lip.png') })
  const r = (await page.evaluate(() => window.__spike.rifts()))[0]
  await page.evaluate(() => window.__spike.advance(7))
  await page.waitForTimeout(1500)
  console.log('rift ship after 7 s', JSON.stringify(await page.evaluate(() => ({ p: window.__spike.shipPos(), s: window.__spike.sim() }))), 'rift', JSON.stringify(r))
  await page.screenshot({ path: shotPath('screenshots/rift-bounce.png') })
  await page.evaluate((a) => { window.__spike.focus(a.x, 0, a.z); window.__spike.view(1.2, 0.45, 150) }, r)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/rift-along.png') })
  await page.evaluate((a) => { const p = window.__spike.shipPos(); const k = -(a.hw + 2) / Math.hypot(p.x - a.x, p.z - a.z); window.__spike.focus(a.x + (p.x - a.x) * k, 4, a.z + (p.z - a.z) * k); window.__spike.view(2.2, 0.3, 16) }, r) // the opposite lip from 16 m: a close look at its edge (the 2 m grid)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/rift-close.png') })
  await page.evaluate((a) => { window.__spike.teleport(a.x + a.hw + 45, a.z, 1.57); window.__spike.focus(); window.__spike.exploreAll(900) }, r)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/rift-minimap.png') })
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/rift-map.png') })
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
  await page.screenshot({ path: shotPath('screenshots/outcrop-front.png') })
  const o = (await page.evaluate(() => window.__spike.outcrops()))[0]
  console.log('outcrop', JSON.stringify({ x: o.x, z: o.z, w: o.w, d: o.d, tiers: o.tiers, baseY: o.baseY, stairs: o.stairs, spots: o.spots.length }))
  await page.evaluate(() => window.__spike.advance(7))
  await page.waitForTimeout(1500)
  console.log('outcrop ship after 7 s', JSON.stringify(await page.evaluate(() => ({ p: window.__spike.shipPos(), s: window.__spike.sim() }))))
  await page.screenshot({ path: shotPath('screenshots/outcrop-bounce.png') })
  const top = o.baseY + o.tiers * 2
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top, a.z); window.__spike.view(2.4, 1.0, 40) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-top.png') })
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top * 0.5, a.z); window.__spike.view(0.9, 0.25, 45) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-side.png') })
  const s0 = o.spots.find((q) => q.kind === 'stair')
  await page.evaluate((a) => { window.__spike.teleport(a.x + 80, a.z, 1.57); window.__spike.focus(a.x, a.y, a.z); window.__spike.view(1.6, 0.5, 16) }, s0)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-stairs.png') })
  await page.evaluate((a) => { window.__spike.teleport(a.x + 60, a.z, 1.57); window.__spike.focus(); window.__spike.exploreAll(900) }, o)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-minimap.png') })
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-map.png') })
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
  await page.screenshot({ path: shotPath('screenshots/outcrop-life-front.png') })
  const o = (await page.evaluate(() => window.__spike.outcrops()))[0]
  const life = (await page.evaluate(() => window.__spike.outcropLife()))[0]
  console.log('outcrop-life', JSON.stringify({ nodes: life.nodes.length, people: life.people.map((q) => `${q.model.replace('chars/character-', '')} ${q.goal} ${q.clip} y=${q.y.toFixed(1)}`) }))
  const top = o.baseY + o.tiers * 2
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top, a.z); window.__spike.view(2.4, 1.0, 40) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-life-top.png') })
  const k = life.people[0] // the knight on guard, close up from above and from the plateau's far side (the low walls hide a person from a low camera)
  await page.evaluate((a) => { window.__spike.focus(a.x, a.y + 0.7, a.z); window.__spike.view(2.4, 1.0, 9) }, k)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-life-close.png') })
  const s0 = o.spots.find((q) => q.kind === 'stair')
  await page.evaluate((a) => { window.__spike.focus(a.x, a.y + 1, a.z); window.__spike.view(1.6, 0.35, 22) }, s0)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-life-stairs.png') })
  await page.evaluate(() => window.__spike.advance(25))
  await page.evaluate((a) => { window.__spike.focus(a.x, a.top * 0.7, a.z); window.__spike.view(0.9, 0.3, 36) }, { x: o.x, z: o.z, top })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/outcrop-life-side.png') })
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
  await p2.screenshot({ path: shotPath('screenshots/outcrop-life-minimap.png') })
  await p2.keyboard.press('KeyM')
  await p2.waitForTimeout(1500)
  await p2.screenshot({ path: shotPath('screenshots/outcrop-life-map.png') })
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
  await page.screenshot({ path: shotPath('screenshots/forest-front.png') })
  const f = (await page.evaluate(() => window.__spike.forests()))[0]
  console.log('forest', JSON.stringify({ x: f.x, z: f.z, rMax: f.rMax, posts: f.posts.map((p) => `${p.kind} y=${p.y.toFixed(1)}`) }))
  await page.evaluate(() => window.__spike.advance(7))
  await page.waitForTimeout(1500)
  console.log('forest ship after 7 s', JSON.stringify(await page.evaluate(() => ({ p: window.__spike.shipPos(), s: window.__spike.sim() }))))
  await page.screenshot({ path: shotPath('screenshots/forest-bounce.png') })
  for (const kind of ['lookout', 'treehouse', 'ledge']) {
    const p = f.posts.find((q) => q.kind === kind)
    if (!p) { console.log('forest: no', kind); continue }
    const out = Math.atan2(Math.sin(p.face), Math.cos(p.face)) // face = atan2(dx, dz) of the way out; a camera yaw of 0 sits behind the ship: look at the post from outside with the view yaw measured from the ship's heading (the ship faces the forest)
    await page.evaluate((a) => { window.__spike.focus(a.x, a.y - 1, a.z); window.__spike.view(0, 0.25, 22) }, p)
    await page.waitForTimeout(2500)
    await page.screenshot({ path: shotPath(`screenshots/forest-post-${kind}.png`) })
  }
  await page.evaluate((a) => { window.__spike.focus(a.x, 6, a.z); window.__spike.view(0.6, 0.9, 150) }, f)
  await page.waitForTimeout(3000)
  await page.screenshot({ path: shotPath('screenshots/forest-top.png') })
  console.log('forest', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
  const p2 = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  p2.on('pageerror', (e) => errors.push(e.message))
  await p2.addInitScript(() => { navigator.getGamepads = () => [] })
  await p2.goto(`${base}?scene=forest&auto`)
  await p2.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await p2.evaluate((a) => { window.__spike.teleport(a.x + a.rMax + 40, a.z, 1.57); window.__spike.focus(); window.__spike.exploreAll(900) }, f)
  await p2.waitForTimeout(2500)
  await p2.screenshot({ path: shotPath('screenshots/forest-minimap.png') })
  await p2.keyboard.press('KeyM')
  await p2.waitForTimeout(1500)
  await p2.screenshot({ path: shotPath('screenshots/forest-map.png') })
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
  await page.screenshot({ path: shotPath('screenshots/forest-life-front.png') })
  const f = (await page.evaluate(() => window.__spike.forests()))[0]
  const life = (await page.evaluate(() => window.__spike.forestLife()))[0]
  console.log('forest-life', JSON.stringify(life.people.map((q) => `${q.kind} ${q.goal} ${q.clip} rotY=${q.rotY.toFixed(2)}`)))
  const p0 = life.people[0]
  await page.evaluate((a) => { window.__spike.focus(a.x, a.y + 0.7, a.z); window.__spike.view(0, 0.2, 9) }, p0)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/forest-life-close.png') })
  await page.evaluate((a) => { window.__spike.teleport(a.x + a.rMax + 250, a.z, 1.57); window.__spike.advance(1) }, f)
  await page.waitForTimeout(1500)
  console.log('forest-life away', JSON.stringify((await page.evaluate(() => window.__spike.forestLife()))[0].people.map((q) => `${q.goal} ${q.clip} rotY=${q.rotY.toFixed(2)}`)))
  console.log('forest-life', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
if (names.includes('lighthouse') || names.includes('lighthouse-far') || names.includes('lighthouse-far-dust')) { // a lighthouse (Q268) at midnight: the tower and beam from 140 m, the light pool on the ground, the far beacon from 900 m (flaring and between flashes), the minimap and the world map: screenshots/lighthouse-*.png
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
    await page.screenshot({ path: shotPath('screenshots/lighthouse-near.png') })
    // beam turned to cross the view sideways
    await align(page, false)
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath('screenshots/lighthouse-beam.png') })
    // the fit of the tower on its spire (or plateau), by day: two sides at 40 m
    await page.evaluate(() => window.__spike.setTime(200))
    for (const [label, yaw] of [['fit', 0.8], ['fit2', 3.9]]) {
      await page.evaluate((a) => { window.__spike.focus(a.x, a.y, a.z); window.__spike.view(a.yaw, 0.12, 42) }, { x: l.x, y: l.baseY + 6, z: l.z, yaw })
      await page.waitForTimeout(2500)
      await page.screenshot({ path: shotPath(`screenshots/lighthouse-${label}.png`) })
    }
    await page.evaluate(() => window.__spike.setTime(426))
    // the pool: camera high looking down at the ground under the beam, 45 m from the tower
    await page.evaluate((a) => { window.__spike.focus(a.x, a.y, a.z); window.__spike.view(0.6, 0.9, 90) }, { x: l.x, y: l.baseY * 0.3, z: l.z })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: shotPath('screenshots/lighthouse-pool.png') })
    await page.evaluate(() => { window.__spike.focus(); window.__spike.exploreAll(900) })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: shotPath('screenshots/lighthouse-minimap.png') })
    await page.keyboard.press('KeyM')
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath('screenshots/lighthouse-map.png') })
    console.log('lighthouse', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
  if (names.includes('lighthouse-far')) {
    const page = await open('lighthouse-far')
    await page.evaluate(() => window.__spike.view(-0.3, 0.1, 26))
    await page.waitForTimeout(2500)
    console.log('lighthouse-far align away', await align(page, false))
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath('screenshots/lighthouse-far-between.png') })
    console.log('lighthouse-far align toward', await align(page, true))
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath('screenshots/lighthouse-far.png') })
    console.log('lighthouse-far', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
  if (names.includes('lighthouse-far-dust')) { // Q235: the same far beacon in dust 0.9, at the moment the beam points at the camera: screenshots/lighthouse-far-dust.png
    const page = await open('lighthouse-far-dust')
    await page.evaluate(() => window.__spike.view(-0.3, 0.1, 26))
    await page.waitForTimeout(2500)
    console.log('lighthouse-far-dust align toward', await align(page, true))
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shotPath('screenshots/lighthouse-far-dust.png') })
    console.log('lighthouse-far-dust', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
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
  await page.screenshot({ path: shotPath('screenshots/trails-fresh.png') })
  await page.evaluate(() => { const p = window.__spike.shipPos(); window.__spike.focus(p.x, p.y, p.z + 40); window.__spike.view(0, 1.1, 45) }) // hold the camera on a stretch of the furrow behind the ship (the ship drives on)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/trails-held.png') })
  await page.evaluate(() => window.__spike.scrubTrails(450)) // half of shipTrailLife (900 s)
  await page.waitForTimeout(10000) // the refresh re-uploads the aged chunk (trailRefresh 8 s)
  await page.screenshot({ path: shotPath('screenshots/trails-half.png') })
  await page.evaluate(() => window.__spike.scrubTrails(800))
  await page.waitForTimeout(10000)
  await page.screenshot({ path: shotPath('screenshots/trails-gone.png') })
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
    await page.screenshot({ path: process.env.BEDS_VIEW ? shotPath(`screenshots/beds-x-${label}.png`) : shotPath(`screenshots/beds-${label}.png`) })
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
    await page.screenshot({ path: process.env.GARDEN_VIEW ? shotPath(`screenshots/garden-x-${label}.png`) : shotPath(`screenshots/garden-${label}.png`) })
  }
  await shot('outside', { x: g.x, y: 0, z: g.z }, [Math.PI, 0.45, 60])
  await shot('top', g, [0.3, 1.2, 6], { fn: (gr) => window.__spike.gardenSet(gr), arg: [0, 1, 2, 3, 4, 2.5, 3.5, 1.5] })
  await shot('side', g, [0.9, 0.35, 5.5])
  await shot('stages', g, [-0.6, 0.55, 4], { fn: (gr) => window.__spike.gardenSet(gr), arg: [4, 4, 3, 1, 2, 4, 0, 3] })
  // A carrier: every cell ripe, step the village until somebody carries a crop (or a crate), then look at her
  await page.evaluate(() => window.__spike.gardenSet([4, 4, 4, 4, 4, 4, 4, 4]))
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
if (names.includes('animals')) { // the animals (Q261): herd (cows grazing a half eaten pasture, close and wider), the hunt (chase then the kill), the cat fight (and a clip check: two frames 0.3 s apart of running animals), the sand fish (leaping beside the bow, then circling after the ship slowed). Writes screenshots/animals-*.png
  const only = process.env.ANIMALS_ONLY
  const shotOf = async (scene, label, adv, setup, view) => {
    if (only && only !== scene) return
    const page = await browser.newPage({ viewport: { width: 1024, height: 576 }, deviceScaleFactor: 1 })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    if (process.env.SHOT_DEBUG) page.on('console', (m) => console.log('  console:', m.text()))
    await page.goto(`${base}?scene=${scene}&auto`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.setControls(false))
    let at = 0
    for (const [t, name, focus, v, extra] of label) {
      await page.evaluate((s) => window.__spike.advance(s), t - at); at = t
      const a = await page.evaluate(() => window.__spike.animals())
      const f = focus(a)
      if (f) await page.evaluate(([f, v]) => { window.__spike.focus(f[0], f[1], f[2]); window.__spike.view(...v) }, [f, v])
      else await page.evaluate((v) => window.__spike.view(...v), v)
      await page.waitForTimeout(2500)
      await page.screenshot({ path: shotPath(`screenshots/animals-${name}.png`) })
      if (extra) { await page.waitForTimeout(300); await page.screenshot({ path: shotPath(`screenshots/animals-${name}-b.png`) }) }
      const b = await page.evaluate(() => window.__spike.animals())
      console.log(scene, name, JSON.stringify({ herds: b.herds.map((h) => `${h.species}${h.count}:${h.mode}`), cats: b.cats.map((c) => `${c.species}${c.count}:${c.mode}:${c.hunger}`), drawn: b.drawn, fish: b.fish?.length }))
    }
    console.log(scene, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
  const herdAt = (a, id = 0) => { const h = a.herds[id]; return [h.x, 0.8, h.z] }
  const mid = (a) => { const h = a.herds.find((q) => q.species === 'deer'), l = a.cats.find((c) => c.species === 'lion'); return [(h.x + l.x) / 2, 0.8, (h.z + l.z) / 2] }
  const lionAt = (a) => { const l = a.cats.find((c) => c.species === 'lion'); return [l.x, 0.6, l.z] }
  const catsAt = (a) => { const l = a.cats.find((c) => c.species === 'lion'), t = a.cats.find((c) => c.species === 'tiger'); return [(l.x + t.x) / 2, 0.8, (l.z + t.z) / 2] }
  await shotOf('herd', [[3, 'herd-close', (a) => herdAt(a), [0.6, 0.22, 16]], [3, 'herd-wide', (a) => herdAt(a), [0.2, 0.3, 45]]])
  await shotOf('hunt', [[12, 'hunt-stalk', mid, [1.6, 0.35, 75]], [25.5, 'hunt-chase', lionAt, [0.9, 0.12, 6.5], true], [34, 'hunt-eat', lionAt, [1.2, 0.25, 12]]])
  await shotOf('cat-fight', [[4, 'fight-start', catsAt, [0.5, 0.3, 40]], [9, 'fight', catsAt, [0.9, 0.2, 14], true], [20, 'fight-after', catsAt, [0.5, 0.35, 60]]])
  await shotOf('sandfish', [[6, 'fish-bow', () => null, [0.6, 0.25, 14]], [8, 'fish-leap', () => null, [1.3, 0.15, 12]], [30, 'fish-circle', () => null, [0.4, 0.5, 40]]])
}
if (names.includes('trains') || names.includes('runner-behind')) { // the Ridge Line (Q260): the village runner docked, chasing the express, alongside it with people hopping, and back; the express steering round a big rock; the night transfer in dust; and the maps. Writes screenshots/trains-*.png
  const only = process.env.TRAINS_ONLY
  const errors = []
  const shotOf = async (scene, shots, query = '') => {
    if (only && !only.split(',').includes(scene)) return
    const page = await browser.newPage({ viewport: { width: 1024, height: 576 }, deviceScaleFactor: 1 })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    if (process.env.SHOT_DEBUG) page.on('console', (m) => console.log('  console:', m.text()))
    await page.goto(`${base}?scene=${scene}&auto${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.setControls(false))
    let at = 0
    for (const [t, name, focus, v, extra] of shots) {
      await page.evaluate((s) => window.__spike.advance(s), t - at); at = t
      const f = focus ? await page.evaluate(focus) : undefined
      if (f) await page.evaluate(([f, v]) => { window.__spike.focus(f.x, f.y, f.z); window.__spike.view(...v) }, [f, v])
      else await page.evaluate((v) => window.__spike.view(...v), v)
      if (extra) await page.evaluate(extra)
      await page.waitForTimeout(2500)
      await page.screenshot({ path: shotPath(`screenshots/trains-${name}.png`) })
      console.log(scene, name, JSON.stringify(await page.evaluate(() => window.__spike.trains() && { trains: window.__spike.trains().trains, census: window.__spike.trains().census })))
    }
    console.log(scene, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
  const trainPos = (i, dy = 3, d = 20) => `(() => { const p = window.__spike.trainAt(${i}, ${d}); return { x: p.x, y: p.y + ${dy}, z: p.z } })()`
  const runnerPos = (dy = 2) => `(() => { const t = window.__spike.trains(), r = t.runners.find((q) => q.ph > 0) ?? t.runners[0], p = window.__spike.trainAt(0); return { x: r.x, y: p.y + ${dy}, z: r.z } })()`
  await shotOf('train-runner', [
    [3, 'runner-dock', runnerPos(2), [0.4, 0.3, 40]],
    [9, 'runner-out', runnerPos(2), [0.8, 0.25, 30]],
    [15, 'runner-alongside', trainPos(0, 3), [0.9, 0.2, 38]],
    [18, 'runner-hop', runnerPos(3), [1.4, 0.3, 16]],
    [36, 'runner-back', runnerPos(2), [0.5, 0.3, 40]],
  ])
  // Q317: the boat trains (houseboats, ferries, tugs, cargo ships) by day: the express from the side and from the front, the freight, a coupling close-up, and the night with lit windows and headlights. Writes screenshots/trains-boats-*.png
  await shotOf('train-runner', [
    [14, 'boats-express-side', trainPos(0, 3), [1.6, 0.25, 85]],
    [14, 'boats-express-front', trainPos(0, 3), [0.4, 0.2, 60]],
    [14, 'boats-express-three-quarter', trainPos(0, 3), [2.2, 0.35, 45]],
    [14, 'boats-coupling', trainPos(0, 2), [1.2, 0.3, 14]],
    [14, 'boats-freight-side', trainPos(1, 3), [1.6, 0.25, 85]],
    [14, 'boats-freight-loads', trainPos(1, 2, 33), [2.0, 0.35, 24]],
    [14, 'boats-freight-three-quarter', trainPos(1, 3), [2.2, 0.35, 45]],
  ])
  await shotOf('runner-behind', [[1, 'behind-start', null, [0.3, 0.25, 70]], [10, 'behind-runner', runnerPos(2), [0.9, 0.3, 55]], [25, 'behind-later', runnerPos(2), [0.6, 0.3, 80]]]) // (Q316: the express passes behind the village; the runner never goes through it)
  await shotOf('train-obstacle', [[0.5, 'obstacle-start', trainPos(0, 3), [0.6, 0.3, 120]], [10, 'obstacle-steer', trainPos(0, 3), [0.5, 0.35, 90]], [18, 'obstacle-past', trainPos(0, 3), [1.2, 0.3, 80]]])
  await shotOf('train-night', [[11, 'night-runner', runnerPos(3), [0.5, 0.2, 35]], [16, 'night-train', trainPos(0, 2), [0.6, 0.2, 40]], [16, 'boats-night-side', trainPos(0, 3), [1.6, 0.25, 85]], [16, 'boats-night-front', trainPos(0, 3), [0.3, 0.15, 50]]])
  if (!only || only.split(',').includes('maps')) { // the maps: the line along the explored cells only (here the whole world is explored), the stations and, on the minimap, the two trains
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=train-runner&auto`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => { window.__spike.advance(6); window.__spike.exploreAll(1500); window.__spike.setMinimap('far', true); window.__spike.setControls(false) })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: shotPath('screenshots/trains-minimap.png') })
    await page.keyboard.press('KeyM')
    await page.waitForTimeout(2000)
    await page.screenshot({ path: shotPath('screenshots/trains-map.png') })
    console.log('maps', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
    await page.close()
  }
}
if (names.some((n) => n.startsWith('waypoint'))) { // the waypoint (Q297 highlights): the light column by day, at night, the far beacon, the map cursor + marker, the minimap marker + rim arrow, the touch map: screenshots/waypoint-*.png
  const errors = []
  const open = async (scene, viewport = { width: 1280, height: 720 }, query = '') => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}?scene=${scene}${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    return page
  }
  for (const [scene, out] of [['waypoint', 'waypoint-day'], ['waypoint-night', 'waypoint-night'], ['waypoint-far', 'waypoint-far']]) {
    const page = await open(scene)
    await page.waitForTimeout(2500)
    console.log(scene, JSON.stringify(await page.evaluate(() => window.__spike.waypoint())))
    await page.screenshot({ path: shotPath(`screenshots/${out}.png`) })
    if (scene === 'waypoint') {
      await page.evaluate(() => window.__spike.exploreAll(900))
      await page.keyboard.press('KeyM') // the map: the cursor starts on the ship; W A S D move it, Enter sets a waypoint, Delete clears it
      await page.waitForTimeout(500)
      await page.keyboard.down('KeyD'); await page.waitForTimeout(900); await page.keyboard.up('KeyD')
      await page.keyboard.down('KeyW'); await page.waitForTimeout(900); await page.keyboard.up('KeyW')
      await page.waitForTimeout(800)
      await page.screenshot({ path: shotPath('screenshots/waypoint-map.png') })
      await page.keyboard.press('Enter') // a second waypoint replaces the first
      await page.waitForTimeout(500)
      console.log('after Enter', JSON.stringify(await page.evaluate(() => window.__spike.waypoint())))
      await page.keyboard.press('KeyM')
      await page.waitForTimeout(1500)
      await page.screenshot({ path: shotPath('screenshots/waypoint-minimap.png') })
    }
    await page.close()
  }
  const touch = await open('waypoint', { width: 800, height: 330 }, '&touch')
  await touch.evaluate(() => window.__spike.exploreAll(900))
  await touch.evaluate(() => window.__spike.setControls(false))
  await touch.evaluate(() => { window.__spike.showMap(); window.__spike.setCursor(120, -200) }) // (a key press would switch the page back to keys: the map is opened by the hook, the cursor placed by it; the tap and WP button routes are unit tested)
  await touch.waitForTimeout(1200)
  await touch.screenshot({ path: shotPath('screenshots/waypoint-touch-map.png') })
  console.log('touch map', JSON.stringify(await touch.evaluate(() => window.__spike.waypoint())), errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await touch.close()
}
if (names.includes('marina')) { // Q238 slice 1: the houseboat villages of world 1 (scene `marina`, internal id marina): the approach along the quay's lane, a gangplank close-up, the top-down layout, the bounce off a houseboat (&auto), the minimap, the world map with the legend, and the express beside one (its cars are the same houseboats): screenshots/q238/<date>-marina-*.png
  mkdirSync('screenshots/q238', { recursive: true })
  const out = (n) => shotPath(`screenshots/q238/marina-${n}.png`), errors = []
  const open = async (url, viewport = { width: 1280, height: 720 }) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}${url}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    return page
  }
  const local = (m, u, v) => ({ x: m.x + u * Math.cos(m.yaw) - v * Math.sin(m.yaw), z: m.z + u * Math.sin(m.yaw) + v * Math.cos(m.yaw) }) // a marina's frame (src/sim/marinas.ts toWorld)
  const settle = async (page, secs = 1) => { await page.evaluate((s) => window.__spike.advance(s), secs); await page.waitForTimeout(2500) }
  const page = await open('?scene=marina')
  const info = await page.evaluate(() => window.__spike.marinas())
  console.log('marinas', JSON.stringify(info.list.map((m) => ({ name: m.name, size: m.size, houses: m.houses.length, x: Math.round(m.x), z: Math.round(m.z), uEnd: m.uEnd }))))
  const [m, m2] = info.list
  const dir = { x: m.harbor.exit.x - m.harbor.entry.x, z: m.harbor.exit.z - m.harbor.entry.z }, dl = Math.hypot(dir.x, dir.z)
  const onLane = (s) => ({ x: m.harbor.x + dir.x / dl * s, z: m.harbor.z + dir.z / dl * s })
  // 1. the approach: 45 m before the quay's middle on its lane, heading along it (a ship sails by with the houseboats on one side)
  const a = onLane(-45)
  await page.evaluate(([x, z, h]) => { window.__spike.setControls(false); window.__spike.teleport(x, z, h) }, [a.x, a.z, m.harbor.heading])
  await settle(page)
  await page.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 2, z); window.__spike.view(0.75, 0.28, 62) }, [(a.x + m.cx) / 2, m.groundY, (a.z + m.cz) / 2]) // (the camera orbits the point between the ship and the village)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: out('approach') })
  await page.evaluate(() => window.__spike.focus())
  const b = onLane(-12)
  await page.evaluate(([x, z, h]) => { window.__spike.teleport(x, z, h); window.__spike.view(0.9, 0.3, 24) }, [b.x, b.z, m.harbor.heading])
  await settle(page, 0.2)
  await page.screenshot({ path: out('quay') })
  // 2. a gangplank close-up (the first houseboat's): the camera orbits the plank
  const h0 = info.list[0].houses[0], gu = Math.max(2.5, Math.round(h0.u / 2.5) * 2.5), gp = local(m, gu, h0.side * 2.5)
  await page.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 1, z); window.__spike.view(-0.8, 0.35, 9) }, [gp.x, info.list[0].groundY, gp.z])
  await settle(page, 0.2)
  await page.screenshot({ path: out('gangplank') })
  await page.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 1, z); window.__spike.view(2.3, 0.25, 12) }, [gp.x, info.list[0].groundY, gp.z])
  await page.waitForTimeout(1500)
  await page.screenshot({ path: out('gangplank-b') })
  // 3. top-down over the whole village
  const mid = local(m, m.uEnd / 2, 0)
  await page.evaluate(([x, y, z, d]) => { window.__spike.focus(x, y, z); window.__spike.view(0, 1.5, d) }, [mid.x, m.groundY, mid.z, Math.max(70, m.uEnd * 1.25)])
  await page.waitForTimeout(2000)
  await page.screenshot({ path: out('top-down') })
  await page.evaluate(([x, y, z, d]) => { window.__spike.focus(x, y, z); window.__spike.view(0.6, 0.45, d) }, [mid.x, m.groundY, mid.z, Math.max(60, m.uEnd * 1.1)])
  await page.waitForTimeout(1500)
  await page.screenshot({ path: out('overview') })
  // 5. the minimap (mid range, ship 70 m off the quay) and 6. the world map with the legend on
  await page.evaluate(([x, z, h]) => { window.__spike.focus(); window.__spike.view(0, 0.5, 30); window.__spike.teleport(x, z, h); window.__spike.exploreAll(1500); window.__spike.setMinimap('mid', false); window.__spike.setControls(false) }, [onLane(-70).x, onLane(-70).z, m.harbor.heading])
  await page.waitForTimeout(2500)
  await page.screenshot({ path: out('minimap') })
  const marks = (await page.evaluate(() => window.__spike.marinas())).marks
  await page.evaluate(([x, z]) => { window.__spike.setLegend('on'); window.__spike.showMap(); window.__spike.setCursor(x, z) }, [m.cx + 70, m.cz + 90]) // (the cursor beside the mark, not on it)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: out('world-map') })
  console.log('marks on the maps', JSON.stringify(marks))
  await page.close()
  // 4. the bounce: &auto, the ship rolls at the houseboats at 8 m/s
  const bp = await open('?scene=marina&auto')
  await bp.evaluate(() => { window.__spike.setControls(false) })
  for (const s of [3, 7, 12]) { await bp.evaluate((t) => window.__spike.advance(t), s === 3 ? 3 : 4); await bp.waitForTimeout(1200); await bp.screenshot({ path: out(`bounce-${s}s`) }); console.log('bounce', s, 'ship', JSON.stringify(await bp.evaluate(() => window.__spike.shipPos()))) }
  await bp.close()
  // 7. the express beside a houseboat village: its cars are the same houseboats. The head starts 56 m (4 s at cruise) short of where it should be: advance(4) leaves the train abreast of the walkway, 40 m off its +v side
  const tp = await open('?scene=train-obstacle')
  const ti = await tp.evaluate(() => window.__spike.marinas())
  const tm = ti.list[0], ux = Math.cos(tm.yaw), uz = Math.sin(tm.yaw), side = 1
  const head = local(tm, tm.uEnd * 0.5 + 40 - 56, side * 40), psi = Math.atan2(-ux, -uz)
  const placed = await tp.evaluate(([x, z, h]) => window.__spike.placeTrain(0, x, z, h), [head.x, head.z, psi])
  const eye = local(tm, -45, 0)
  await tp.evaluate(([x, z, h]) => { window.__spike.setControls(false); window.__spike.teleport(x, z, h) }, [eye.x, eye.z, tm.harbor.heading])
  await tp.evaluate(() => window.__spike.advance(4))
  const mid2 = local(tm, tm.uEnd * 0.5, side * 22)
  await tp.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 2, z); window.__spike.view(2.4, 0.3, 75) }, [mid2.x, tm.groundY, mid2.z])
  await tp.waitForTimeout(2500)
  await tp.screenshot({ path: out('express') })
  console.log('express placed', placed, JSON.stringify(await tp.evaluate(() => window.__spike.trains()?.trains.map((t) => [t.kind, t.x, t.z]))), 'marina', Math.round(tm.cx), Math.round(tm.cz))
  await tp.close()
  console.log('marina', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('marina-dock')) { // Q238 slice 2: docked at the big houseboat village of world 1 (scene `marina-dock`, place id 100): the keeper's menu (Sleep, Sell supplies, News, Set sail) on desktop 1280x720 and touch 800x330 / 844x390 / 667x375, with supplies aboard (the sell row), the hold on Sell supplies, and the ship at the quay seen from outside. Writes screenshots/q238/<date>-marina-dock-<size>-<step>.png
  mkdirSync('screenshots/q238', { recursive: true })
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-844x390', { width: 844, height: 390 }, '&touch&insets=0,47,21,47'], ['touch-667x375', { width: 667, height: 375 }, '&touch&insets=0,47,21,47']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?scene=marina-dock${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.advance(1))
    await page.waitForTimeout(2500)
    const rows = () => page.evaluate(() => { const v = window.__spike.visit(); return { dock: window.__spike.dock().phase, screen: v.screen, choices: v.choices.map((r) => `${r.id}${r.enabled ? '' : ' (grey)'}`), cargo: window.__spike.cargo().n, coins: window.__spike.purse().coins } })
    const snap = async (step) => { await page.waitForTimeout(500); await page.screenshot({ path: shotPath(`screenshots/q238/marina-dock-${label}-${step}.png`) }); console.log('marina-dock', label, step, JSON.stringify(await rows())) }
    await snap('top') // (nothing aboard: Sell supplies greyed)
    await page.evaluate(() => window.__spike.setCargo([{ from: 1, n: 5, paid: 50 }, { from: 0, n: 3, paid: 30 }])); await snap('supplies')
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200)
    await page.keyboard.down('Enter'); await page.waitForTimeout(350); await snap('holding'); await page.keyboard.up('Enter') // (the hold on Sell supplies)
    if (label === 'desktop') {
      await page.evaluate(() => window.__spike.dockRow('news')); await page.waitForTimeout(1500); await snap('news')
      await page.evaluate(() => window.__spike.endTalk())
      await page.evaluate(() => { const s = window.__spike; s.undockNow(); s.advance(60) }); await page.waitForTimeout(800)
      await page.evaluate(() => window.__spike.exploreAll(400))
      for (let i = 0; i < 8; i++) { await page.evaluate(() => window.__spike.advance(1)); await page.waitForTimeout(50) }
      const o = await page.evaluate(() => window.__spike.dock()); console.log('marina-dock after undock', JSON.stringify({ phase: o.phase, offer: o.offer, sim: o.sim }))
      await page.evaluate(() => { window.__spike.dockNow() })
      let shot = false
      for (let i = 0; i < 400; i++) {
        const st = await page.evaluate(() => { window.__spike.advance(0.25); const d = window.__spike.dock(); return { phase: d.phase, v: d.v ?? 99, leg: d.leg, legs: d.plan?.legs } })
        if (!shot && st.phase === 'docking' && st.leg === st.legs - 1 && st.v < 2.5) { shot = true; await page.waitForTimeout(1200); await page.screenshot({ path: shotPath('screenshots/q238/marina-dock-quay.png') }) } // (the docking cinematic, the ship drawing up beside the quay)
        if (st.phase === 'docked') break
      }
      await page.waitForTimeout(1500); await snap('redocked')
    }
    await page.close()
  }
  console.log('marina-dock', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('marina-folk')) { // Q238 slice 3: the people of the houseboat village of world 1 by day (scene `marina`: the keeper on the quay, a fisher at the water's edge, people on the planks) and by night (scene `marina-night`: lit windows, burning torches, everybody inside): screenshots/q238/<date>-marina-folk-*.png
  mkdirSync('screenshots/q238', { recursive: true })
  const errors = [], out = (n) => shotPath(`screenshots/q238/marina-folk-${n}.png`)
  const local = (m, u, v) => ({ x: m.x + u * Math.cos(m.yaw) - v * Math.sin(m.yaw), z: m.z + u * Math.sin(m.yaw) + v * Math.cos(m.yaw) })
  const open = async (url) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => [] })
    await page.goto(`${base}${url}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
    await page.evaluate(() => window.__spike.setControls(false))
    return page
  }
  for (const [scene, label] of [['marina', 'day'], ['marina-night', 'night']]) {
    const page = await open(`?scene=${scene}`)
    await page.evaluate(() => window.__spike.advance(30)) // (the people are simulated: let them settle in and walk)
    await page.waitForTimeout(2500)
    const m = (await page.evaluate(() => window.__spike.marinas())).list[0], life = (await page.evaluate(() => window.__spike.marinaLife()))[0]
    console.log('marina-folk', label, JSON.stringify({ name: m.name, people: life.people.map((q) => [q.key, q.role, q.goal, q.clip, q.visible, +q.x.toFixed(1), +q.y.toFixed(2), +q.z.toFixed(1)]) }))
    const mid = local(m, m.uEnd / 2, 0), quay = local(m, 0, 0)
    await page.evaluate(([x, y, z, d]) => { window.__spike.focus(x, y + 1, z); window.__spike.view(0.6, 0.3, d) }, [mid.x, m.groundY, mid.z, Math.max(55, m.uEnd * 1.2)])
    await page.waitForTimeout(1500)
    await page.screenshot({ path: out(`${label}-overview`) })
    await page.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 1, z); window.__spike.view(-0.7, 0.3, 13) }, [quay.x, m.groundY, quay.z])
    await page.waitForTimeout(1500)
    await page.screenshot({ path: out(`${label}-quay`) })
    const who = life.people.find((q) => q.visible && q.role === 'fisher') ?? life.people.find((q) => q.visible)
    if (who) {
      await page.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 0.4, z); window.__spike.view(2.6, 0.15, 6) }, [who.x, who.y, who.z])
      await page.waitForTimeout(1500)
      await page.screenshot({ path: out(`${label}-person`) })
    }
    const end = local(m, m.uEnd - 1, 0)
    await page.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 1, z); window.__spike.view(0.4, 0.25, 16) }, [end.x, m.groundY, end.z])
    await page.waitForTimeout(1500)
    await page.screenshot({ path: out(`${label}-end`) })
    await page.close()
  }
  console.log('marina-folk', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('photo-requests')) { // Q342: the Mayors' photo requests; scenes photo-mayor / photo-show / photo-ruins (Harold's camera in memory) on desktop 1280x720 and touch 800x330, and the spyglass NAMING the new subjects: the ghost ship (ghost-ship), big cats (cat-fight), sand fish (sandfish); screenshots/q342/photo-<label>-<step>.png; the console says the Mayor's rows, the book and the glass's lines
  mkdirSync('screenshots/q342', { recursive: true })
  const errors = []
  const open = async (url, viewport) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}${url}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    return page
  }
  const state = (page) => page.evaluate(() => { const p = window.__spike.photoRequests(), v = window.__spike.visit(); return { book: p.book.requests.map((q) => `${q.giver}#${q.rung}:${q.kind}${q.night ? '/night' : ''}:${q.state}`), rows: v?.choices?.map((r) => `${r.id}${r.enabled ? '' : ' (grey)'}`), night: Math.round(p.night * 100) / 100, toasts: window.__spike.toasts() } })
  const gl = (page) => page.evaluate(() => { const g = window.__spike.glass(); return { on: g.on, zoom: g.zoom, lines: g.lines, cands: g.cands.map((c) => c.key), hidden: g.hidden } })
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch']]) {
    const shot = async (page, name, wait = 700) => { await page.waitForTimeout(wait); await page.screenshot({ path: shotPath(`screenshots/q342/photo-${label}-${name}.png`) }); console.log('photo-requests', label, name, JSON.stringify(await state(page))) }
    for (const name of ['photo-mayor', 'photo-show']) {
      const page = await open(`?scene=${name}${query}`, viewport)
      await page.evaluate(() => window.__spike.advance(1)); await page.waitForTimeout(2500)
      await shot(page, name.slice(6))
      if (name === 'photo-mayor') { // (the held accept: the accepted state, then the Quests row)
        await page.evaluate(() => window.__spike.dockRow('photoAsk')); await shot(page, 'mayor-accepted')
        await page.evaluate(() => { window.__spike.openQuests(); const s = window.__spike; s.setBookTab(s.quests().tabs.indexOf('quests')) }); await shot(page, 'quests', 900)
        console.log('photo-requests', label, 'quests', JSON.stringify(await page.evaluate(() => window.__spike.quests().rows.map((r) => `${r.label} [${r.note ?? ''}]`))), 'waypoint', JSON.stringify(await page.evaluate(() => window.__spike.waypoint?.())))
      } else { // (the held show: the Mayor pays, the next rung opens)
        await page.evaluate(() => window.__spike.dockRow('photoShow')); await shot(page, 'show-paid')
      }
      await page.close()
    }
  }
  { // the day shot of the fallen lighthouse (Q785) (desktop, REAL keys Y and F)
    const page = await open('?scene=photo-ruins', { width: 1280, height: 720 })
    await page.evaluate(() => { window.__spike.exploreAll(500); window.__spike.advance(1) }); await page.waitForTimeout(2500)
    const shot = async (name, wait = 700) => { await page.waitForTimeout(wait); await page.screenshot({ path: shotPath(`screenshots/q342/photo-desktop-${name}.png`) }); console.log('photo-requests', 'desktop', name, JSON.stringify(await state(page))) }
    console.log('photo-requests', 'ruins start', JSON.stringify(await state(page)))
    await page.evaluate(() => { const l = window.__spike.lighthouses()[0], px = l.x + 70, pz = l.z + 50; window.__spike.teleport(px, pz, Math.atan2(-(l.x - px), -(l.z - pz))); window.__spike.advance(1) }); await page.waitForTimeout(1500) // (about 90 m from the tower: inside the photo range, 150 m)
    await page.keyboard.press('KeyY'); await page.waitForTimeout(1200)
    await page.evaluate(() => { const c = window.__spike.glass().cands.find((c) => c.key.startsWith('lh:')); if (c) { window.__spike.glassZoomTo(3); window.__spike.aimGlassAt(c.x, c.y, c.z) } })
    await page.waitForTimeout(900); console.log('photo-requests', 'ruins glass', JSON.stringify(await gl(page)))
    await shot('ruins-glass', 200)
    await page.keyboard.press('KeyF'); await page.waitForTimeout(600); await shot('ruins-taken', 1200)
    await page.keyboard.press('Escape'); await page.waitForTimeout(800)
    await page.evaluate(() => { window.__spike.openQuests(); const s = window.__spike; s.setBookTab(s.quests().tabs.indexOf('quests')) }); await shot('ruins-quests', 900)
    console.log('photo-requests', 'ruins quests', JSON.stringify(await page.evaluate(() => window.__spike.quests().rows.map((r) => `${r.label} [${r.note ?? ''}]`))))
    await page.close()
  }
  for (const [scene, prefix, seconds] of [['ghost-ship', 'ghost', 1], ['cat-fight', 'bigcat:', 7], ['sandfish', 'sandfish', 8]]) { // the glass NAMES the new subjects
    const page = await open(`?scene=${scene}`, { width: 1280, height: 720 })
    await page.evaluate((n) => { window.__spike.advance(n) }, seconds); await page.waitForTimeout(1500)
    if (scene === 'ghost-ship') for (const ang of [0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.8, 5.6]) { // (the ghost is often behind trees from where the scene puts you: look for a spot 130 m from it with a clear line)
      await page.evaluate((ang) => { const g = window.__spike.ghostNow(); if (g) { const px = g.x + Math.cos(ang) * 130, pz = g.z + Math.sin(ang) * 130; window.__spike.teleport(px, pz, Math.atan2(-(g.x - px), -(g.z - pz))); window.__spike.advance(0.2) } }, ang)
      await page.waitForTimeout(700); await page.keyboard.press('KeyY'); await page.waitForTimeout(1000)
      const g = (await gl(page)); if (g.on && g.cands.includes('ghost') && !g.hidden.includes('ghost')) break
      await page.keyboard.press('Escape'); await page.waitForTimeout(700)
    }
    if (!(await gl(page)).on) { await page.keyboard.press('KeyY'); await page.waitForTimeout(1000) }
    const c = await page.evaluate((p) => { const x = window.__spike.glass().cands.find((c) => c.key.startsWith(p)); return x ? { x: x.x, y: x.y, z: x.z, key: x.key } : null }, prefix)
    console.log('photo-requests', scene, 'candidate', JSON.stringify(c), 'all', JSON.stringify((await gl(page)).cands))
    if (c) { await page.evaluate((c) => { window.__spike.glassZoomTo(3); window.__spike.aimGlassAt(c.x, c.y, c.z) }, c); await page.waitForTimeout(1000) }
    console.log('photo-requests', scene, 'glass', JSON.stringify(await gl(page)))
    await page.screenshot({ path: shotPath(`screenshots/q342/photo-glass-${scene}.png`) })
    await page.close()
  }
  console.log('photo-requests', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('races') || names.includes('races-overview') || names.includes('races-finish')) { // Q239 (`races-overview` = only the last part: the course from the water at noon, at night and at two sand times): the race scenes of village 1 of world 1 (race-mayor, race-start, race-run, race-missed, race-finish, race-report) on desktop 1280x720 and touch 800x330 / 844x390, and the course overview at noon, at night and at two sand times: screenshots/q239/<date>-race-*.png
  mkdirSync('screenshots/q239', { recursive: true })
  const errors = []
  const open = async (url, viewport) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}${url}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    return page
  }
  const state = (page) => page.evaluate(() => { const r = window.__spike.race(); return { phase: r.phase, next: r.next, t: r.t && Math.round(r.t * 10) / 10, hud: r.hud, offer: r.offer, quitT: r.quitT, mark: r.mark, requests: r.book.requests.map((q) => `${q.medal}:${q.state}`), races: Object.keys(r.book.records).length } })
  if (names.includes('races') || names.includes('races-finish')) for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-800x330', { width: 800, height: 330 }, '&touch'], ['touch-844x390', { width: 844, height: 390 }, '&touch&insets=0,47,21,47']]) {
    const shot = async (page, name, wait = 700) => { await page.waitForTimeout(wait); await page.screenshot({ path: shotPath(`screenshots/q239/race-${label}-${name}.png`) }); console.log('races', label, name, JSON.stringify(await state(page))) }
    for (const name of names.includes('races') ? ['race-mayor', 'race-report'] : []) {
      const page = await open(`?scene=${name}${query}`, viewport)
      await page.evaluate(() => window.__spike.advance(1)); await page.waitForTimeout(2500)
      await shot(page, name.slice(5))
      if (name === 'race-mayor') { // (the held accept: its ring, then the accepted state with the Quests row)
        await page.evaluate(() => window.__spike.dockRow('raceAsk')); await shot(page, 'mayor-accepted')
        await page.evaluate(() => { window.__spike.openQuests(); const s = window.__spike; s.setBookTab(s.quests().tabs.indexOf('quests')) }); await shot(page, 'quests', 900)
      }
      await page.close()
    }
    for (const name of names.includes('races') ? ['race-start', 'race-run', 'race-missed', 'race-finish'] : ['race-finish']) {
      const page = await open(`?scene=${name}${name === 'race-finish' ? '&auto' : ''}${query}`, viewport)
      await page.evaluate(() => window.__spike.advance(0.1)); await page.waitForTimeout(2500)
      if (name === 'race-start' || name === 'race-run') {
        await shot(page, name.slice(5), 400)
        if (name === 'race-run' && label === 'desktop') { await page.keyboard.down('Enter'); await page.waitForTimeout(500); await shot(page, 'run-quit-hold', 100); await page.keyboard.up('Enter') }
        if (name === 'race-run') { await page.keyboard.down('Enter'); for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__spike.advance(0.3)); await page.waitForTimeout(60) } await page.keyboard.up('Enter'); await shot(page, 'run-quit-done', 600) }
      } else {
        for (let i = 0; i < 120; i++) { await page.waitForTimeout(150); const st = await state(page); if (st.phase === undefined) break } // (the ship sails in real time: 40 m at 8 m/s is 5 s)
        await shot(page, name.slice(5), 500)
        if (name === 'race-finish') { await page.evaluate(() => { window.__spike.openQuests(); const s = window.__spike; s.setBookTab(s.quests().tabs.indexOf('races')) }); await shot(page, 'finish-races-tab', 900) }
      }
      await page.close()
    }
  }
  // the course of village 1 from above (since the gates redesign only the armed start gate and its arrow stand), at noon, at night and at two sand times (the gates ride the live sand)
  for (const [tag, query, night] of [['noon', '', false], ['night', '', true], ['sand240', '&sand=240', false], ['sand420', '&sand=420', false]]) {
    const page = await open(`?scene=race-start${query}`, { width: 1280, height: 720 })
    const info = await page.evaluate(() => window.__spike.race())
    const c = info.courses.find((q) => q.vi === 1)
    const mk = c.marks[Math.floor(c.marks.length / 2)] // the middle mark, on the water path: the camera looks down on the course from there
    await page.evaluate(([x, z, n]) => { const s = window.__spike; s.setControls(false); s.teleport(x, z, 0); s.setCam(0, 1.3, 400); if (n) s.setTime(0) }, [mk.x, mk.z, night])
    await page.evaluate(() => window.__spike.advance(0.5)); await page.waitForTimeout(3500)
    await page.screenshot({ path: shotPath(`screenshots/q239/race-overview-${tag}.png`) })
    // and the start gate close up
    const m0 = c.marks[0], dx = Math.sin(m0.heading), dz = Math.cos(m0.heading)
    await page.evaluate(([x, z, h, n]) => { const s = window.__spike; s.teleport(x, z, h); s.setCam(0.5, 0.18, 24); if (n) s.setTime(0) }, [m0.x - dx * 40, m0.z - dz * 40, Math.atan2(-dx, -dz), night])
    await page.evaluate(() => window.__spike.advance(0.5)); await page.waitForTimeout(3000)
    await page.screenshot({ path: shotPath(`screenshots/q239/race-gate-${tag}.png`) })
    console.log('races overview', tag, JSON.stringify({ length: c.length, marks: c.marks.length }))
    await page.close()
  }
  console.log('races', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('race-tour')) { // Q239: the course fly-over (src/sim/courseTour.ts) of village 1's course, started by the test hook in the race-start scene: shots through the flight in, the glide and the flight back: screenshots/q239/<date>-tour-*.png
  mkdirSync('screenshots/q239', { recursive: true })
  const errors = []
  for (const [label, viewport, query] of [['desktop', { width: 1280, height: 720 }, ''], ['touch-844x390', { width: 844, height: 390 }, '&touch']]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}?scene=race-start${query}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    await page.evaluate(() => { window.__spike.advance(0.1); window.__spike.setControls(false) }); await page.waitForTimeout(2500)
    await page.evaluate(() => window.__spike.courseTour(1))
    const at = [0.25, 0.45, 0.6, 0.75, 0.9] // (shares of the scene: the flight in, the glide's start, middle and end, the flight back)
    let k = 0
    for (let i = 0; i < 400 && k < at.length; i++) {
      const t = await page.evaluate(() => window.__spike.tour())
      if (!t) break
      if (t.t / t.length >= at[k]) { await page.screenshot({ path: shotPath(`screenshots/q239/tour-${label}-${k + 1}.png`) }); console.log('tour', label, k + 1, JSON.stringify({ t: Math.round(t.t * 10) / 10, phase: t.phase, course: t.course, gates: await page.evaluate(() => window.__spike.raceGates?.()) })); k++ }
      await page.waitForTimeout(30)
    }
    console.log('tour', label, 'gates now', await page.evaluate(() => window.__spike.raceGates?.()))
    await page.close()
  }
  console.log('race-tour', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('race-gates')) { // Q239 gates redesign (Pavel 2026-11-26): the start gate with its arrow from the approach side, from the side, the next (plain) gate of a run and the finish gate: screenshots/q239/<date>-gates-*.png
  mkdirSync('screenshots/q239', { recursive: true })
  const errors = []
  const open = async (url) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}${url}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    await page.evaluate(() => { window.__spike.advance(0.1); window.__spike.setControls(false) }); await page.waitForTimeout(2500)
    return page
  }
  const shot = async (page, name) => { await page.waitForTimeout(400); await page.screenshot({ path: shotPath(`screenshots/q239/gates-${name}.png`) }); console.log('gates', name, JSON.stringify(await page.evaluate(() => ({ gates: window.__spike.raceGates(), hud: window.__spike.race().hud })))) }
  let page = await open('?scene=race-start')
  await shot(page, 'start-approach') // (the scene's own view: 45 m before the gate)
  // from beside the gate, the ship facing the gate's side so the arch is seen edge-on, then from high above
  await page.evaluate(() => { const m = window.__spike.race().courses.find((q) => q.vi === 1).marks[0], px = Math.cos(m.heading), pz = -Math.sin(m.heading); window.__spike.teleport(m.x + px * 70, m.z + pz * 70, Math.atan2(px, pz)); window.__spike.setCam(0.3, 0.25, 30) })
  await shot(page, 'start-side')
  await page.evaluate(() => { const m = window.__spike.race().courses.find((q) => q.vi === 1).marks[0], dx = Math.sin(m.heading), dz = Math.cos(m.heading); window.__spike.teleport(m.x - dx * 70, m.z - dz * 70, Math.atan2(-dx, -dz)); window.__spike.setCam(0, 1.2, 120) })
  await shot(page, 'start-above')
  await page.evaluate(() => { const m = window.__spike.race().courses.find((q) => q.vi === 1).marks[0], dx = Math.sin(m.heading), dz = Math.cos(m.heading), px = Math.cos(m.heading), pz = -Math.sin(m.heading); window.__spike.teleport(m.x - dx * 25 + px * 12, m.z - dz * 25 + pz * 12, Math.atan2(-dx, -dz)); window.__spike.setCam(0, 1.0, 30) })
  await shot(page, 'start-arrow-close')
  await page.close()
  page = await open('?scene=race-run'); await shot(page, 'run-next'); await page.close()
  page = await open('?scene=race-finish'); await shot(page, 'finish'); await page.close()
  console.log('race-gates', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('race-slice2')) { // Q239 slice 2 (2026-11-26): the course line on the world map and the minimap (your race armed / running), a split line against your best run (behind and ahead), a gate at night: screenshots/q239/<date>-slice2-*.png
  mkdirSync('screenshots/q239', { recursive: true })
  const errors = [], out = (n) => shotPath(`screenshots/q239/slice2-${n}.png`)
  const open = async (url, viewport = { width: 1280, height: 720 }) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
    await page.goto(`${base}${url}`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    await page.evaluate(() => { window.__spike.advance(0.1); window.__spike.setControls(false) }); await page.waitForTimeout(2500)
    return page
  }
  let page = await open('?scene=race-start') // armed: the whole line, the start gate ringed
  await page.screenshot({ path: out('minimap-armed'), clip: { x: 0, y: 0, width: 250, height: 250 } })
  await page.evaluate(() => window.__spike.showMap()); await page.waitForTimeout(1200)
  await page.screenshot({ path: out('map-armed') })
  await page.close()
  page = await open('?scene=race-run') // running: leg 0 sailed (faint), the next gate ringed
  await page.evaluate(() => { const s = window.__spike; s.raceSet({ next: 3, t: 60 }); const c = s.race().courses.find((q) => q.vi === 1), a = c.marks[2], b = c.marks[3]; s.teleport(a.x + (b.x - a.x) * 0.4, a.z + (b.z - a.z) * 0.4, Math.atan2(a.x - b.x, a.z - b.z)) })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: out('minimap-running'), clip: { x: 0, y: 0, width: 250, height: 250 } })
  await page.evaluate(() => window.__spike.showMap()); await page.waitForTimeout(1200)
  await page.screenshot({ path: out('map-running') })
  await page.close()
  for (const [tag, best] of [['behind', [5, 20, 40, 60, 80, 99]], ['ahead', [30, 50, 70, 90, 110, 130]]]) { // a split against the best run: red when behind, green when ahead
    page = await open('?scene=race-run')
    await page.evaluate((b) => window.__spike.raceBookSet({ records: {}, requests: [], splits: { 1: { ship: b } } }), best)
    await page.evaluate(() => { const s = window.__spike, m = s.race().courses.find((q) => q.vi === 1).marks[1], dx = Math.sin(m.heading), dz = Math.cos(m.heading); s.teleport(m.x - dx * 4, m.z - dz * 4, Math.atan2(-dx, -dz)); s.setSpeed(8); s.setCam(0, 0.35, 22) }) // (4 m before mark 1, on its line, 8 m/s: the scene's ship coasts to a stop in about 9 m)
    for (let i = 0; i < 80 && (await page.evaluate(() => window.__spike.race().next)) === 1; i++) await page.waitForTimeout(100) // (real time: the ship sails the 25 m and the race follows it; `advance` does not step the race)
    await page.waitForTimeout(300)
    console.log('slice2 split', tag, JSON.stringify(await page.evaluate(() => { const r = window.__spike.race(); return { next: r.next, t: r.t, hud: r.hud } })))
    await page.screenshot({ path: out(`split-${tag}`) })
    await page.close()
  }
  page = await open('?scene=race-start') // a gate at night, close: it glows, the arrow stays dim
  await page.evaluate(() => { const s = window.__spike, m = s.race().courses.find((q) => q.vi === 1).marks[0], dx = Math.sin(m.heading), dz = Math.cos(m.heading); s.setTime(395); s.teleport(m.x - dx * 25, m.z - dz * 25, Math.atan2(-dx, -dz)); s.setCam(0.5, 0.3, 28) })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: out('gate-night') })
  await page.close()
  console.log('race-slice2', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
}
if (names.includes('marina-skiff')) { // Q238 slice 4: a village skiff lies at the end of the big houseboat village's quay (scene `marina-skiff`, hook `__spike.marinaSkiff()`), the player's ship drawn up at the berth beside it: screenshots/q238/<date>-marina-skiff-*.png
  mkdirSync('screenshots/q238', { recursive: true })
  const errors = [], out = (n) => shotPath(`screenshots/q238/marina-skiff-${n}.png`)
  const local = (m, u, v) => ({ x: m.x + u * Math.cos(m.yaw) - v * Math.sin(m.yaw), z: m.z + u * Math.sin(m.yaw) + v * Math.cos(m.yaw) })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] })
  await page.goto(`${base}?scene=marina-skiff`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.setControls(false))
  const m = (await page.evaluate(() => window.__spike.marinas())).list[0]
  const k = await page.evaluate(() => window.__spike.marinaSkiff(0, 1, 'sail'))
  await page.evaluate(([x, z, h]) => window.__spike.teleport(x, z, h, false), [m.harbor.x, m.harbor.z, m.harbor.heading]) // (the player's ship at the berth)
  await page.waitForTimeout(1500)
  console.log('marina-skiff', JSON.stringify({ skiff: k, harbor: m.harbor, traffic: (await page.evaluate(() => window.__spike.traffic())).skiffs }))
  const tipView = async (name, yaw, pitch, dist, lift = 0.8) => {
    await page.evaluate(([x, y, z, a, b, d]) => { window.__spike.focus(x, y, z); window.__spike.view(a, b, d) }, [k.x, m.groundY + lift, k.z, yaw, pitch, dist])
    await page.waitForTimeout(1500)
    await page.screenshot({ path: out(name) })
  }
  await tipView('close', 0.9, 0.3, 14)
  await tipView('side', 2.4, 0.25, 22)
  const mid = local(m, 0, 0)
  await page.evaluate(([x, y, z]) => { window.__spike.focus(x, y + 1, z); window.__spike.view(0.6, 0.55, 38) }, [mid.x, m.groundY, mid.z])
  await page.waitForTimeout(1500)
  await page.screenshot({ path: out('above') })
  await page.close()
  console.log('marina-skiff', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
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
  await page.screenshot({ path: process.env.SHOT_OUT ?? shotPath(`screenshots/scenes/${name}.png`) })
  const chars = await page.evaluate(() => window.__spike.characters())
  console.log(name, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok', `characters drawn: ${chars}`)
  await page.close()
}
await browser.close()
await server.close()

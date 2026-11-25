// Q715 slice 2 (Edith, Harold's second quest) on world 1: Harold has told her story (stage 4); the ship waits 60 m from her; the sand is set to a
// head peek (her head is SEEN: stage 5, the Logbook's clue), then to her window: the spyglass aims at her and takes the photo (stage 6). Screenshots:
// the spyglass on her, the map with her mark (cursor beside it), the Logbook's quest with the clue (stage set back to 5 for it). Prints the stages, toasts and the glass's focus.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q715-quest-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5215 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?seed=1&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
const e = await page.evaluate(() => window.__spike.edith())
await page.evaluate(({ x, z }) => { window.__spike.setTime(150); window.__spike.setHaroldStage(4); window.__spike.teleport(x + 55, z + 25, 1.2) }, e)
await page.waitForTimeout(2000)
const P = e.period, peak = e.first + P
// a head peek (one dune pass before her low point)
await page.evaluate((t) => window.__spike.setSand(t), peak - P / 3)
await page.waitForTimeout(2500)
out.afterPeek = await page.evaluate(() => ({ stage: window.__spike.photo().stage, shown: +window.__spike.edith().shown.toFixed(2), toasts: window.__spike.toasts() }))
// her window: the spyglass on her, the photo
await page.evaluate((t) => window.__spike.setSand(t), peak)
await page.waitForTimeout(2500)
await page.evaluate(() => window.__spike.openGlassNow())
await page.waitForTimeout(2500)
await page.evaluate(({ x, z, base }) => window.__spike.aimGlassAt(x, base + 3.5, z), e)
await page.waitForTimeout(800)
out.glass = await page.evaluate(() => { const g = window.__spike.glass(); return { on: g.on, focus: g.focus, lines: g.lines } })
await page.screenshot({ path: shotPath('screenshots/q715-quest-2-spyglass.png') })
out.took = await page.evaluate(() => window.__spike.takeGlassPhotoNow())
await page.waitForTimeout(1500)
out.afterPhoto = await page.evaluate(() => ({ stage: window.__spike.photo().stage, toasts: window.__spike.toasts() }))
await page.evaluate(() => window.__spike.closeGlassNow()); await page.waitForTimeout(2000)
await page.evaluate(() => { window.__spike.setHaroldStage(5); window.__spike.openQuests(); const sp = window.__spike; sp.setBookTab(sp.quests().tabs.indexOf('quests')) })
await page.waitForTimeout(800)
await page.screenshot({ path: shotPath('screenshots/q715-quest-0-logbook-clue.png') })
await page.keyboard.press('Escape'); await page.waitForTimeout(500)
await page.evaluate(({ x, z }) => { window.__spike.showMap(); window.__spike.setCursor(x + 70, z + 40) }, e)
await page.waitForTimeout(800)
await page.screenshot({ path: shotPath('screenshots/q715-quest-1-map-mark.png') })
await page.keyboard.press('Escape'); await page.waitForTimeout(500)
console.log(JSON.stringify(out), errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

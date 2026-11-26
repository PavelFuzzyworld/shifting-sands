// Q716: the Logbook's Villages tab puts a waypoint on a village (Square / X / Delete on any row; Cross on a village without a dock; a short tap on touch).
// World 1: the ship visits every village (they are found), sails home, opens the Logbook's Villages tab, presses X on a village it can travel to and checks
// the waypoint; opens it again, presses X on the same row (removed); then Enter on a village without a dock (waypoint). Screenshot of the tab with the footer.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q716-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5216 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const { getWorld } = await server.ssrLoadModule('/src/sim/world.ts')
const villages = getWorld(1).villages.map((v) => ({ x: v.village.cx, z: v.village.cz, name: v.name, docks: v.village.docks.length }))
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?seed=1&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
for (const v of villages.slice(1)) { await page.evaluate(({ x, z }) => window.__spike.teleport(x + 45, z + 45, 0), v); await page.waitForTimeout(3000) }
await page.evaluate(({ x, z }) => window.__spike.teleport(x + 60, z - 120, 0), villages[0]); await page.waitForTimeout(2500)
const openVillages = async () => { await page.evaluate(() => { const sp = window.__spike; sp.openBookTab(sp.quests().tabs.indexOf('villages')) }); await page.waitForTimeout(700) }
await openVillages()
out.rows = await page.evaluate(() => window.__spike.quests().rows?.map((r) => `${r.id} ${r.label} (${r.note}) ${r.enabled}`) ?? window.__spike.quests())
await page.screenshot({ path: shotPath('screenshots/q716-villages-tab.png') })
await page.keyboard.press('KeyX'); await page.waitForTimeout(600)
out.afterX = await page.evaluate(() => ({ wp: window.__spike.waypoint().waypoint, open: window.__spike.quests().open, toasts: window.__spike.toasts() }))
await openVillages(); await page.keyboard.press('KeyX'); await page.waitForTimeout(600)
out.afterX2 = await page.evaluate(() => ({ wp: window.__spike.waypoint().waypoint, toasts: window.__spike.toasts().slice(-1) }))
const place = await page.evaluate(() => window.__spike.quests().rows.findIndex((r) => r.id.startsWith('place:')))
out.placeRow = place
if (place >= 0) { await openVillages(); for (let i = 0; i < place; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150) } await page.keyboard.press('Enter'); await page.waitForTimeout(600); out.afterEnter = await page.evaluate(() => ({ wp: window.__spike.waypoint().waypoint, open: window.__spike.quests().open, toasts: window.__spike.toasts().slice(-1) })) }
console.log(JSON.stringify(out, null, 1)); if (errors.length) console.log('ERRORS', errors)
await browser.close(); await server.close()

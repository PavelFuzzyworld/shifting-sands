// Q518 screenshots: the pirate line and the perpetual storm over the cut-off south-west region (`?scene=pirate-line`): the sailboat 160 m out from a line ship with the storm wall beyond it, the
// world map with the storm outline and the line ships in sight, the inside of the storm at the rock village. Pirate peace is switched on (the shots show the ships; they do not fire on the boat), so it only prints where the line ships stand and what state they are in. Writes screenshots/q518/*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q518-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q518', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport = { width: 1280, height: 720 }) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} }) // (the debug "pirates leave you alone": the shots show the ships, they do not fire on the boat)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return page
}
const pir = (page) => page.evaluate(() => window.__spike.pirates().ships.filter((p) => p.id >= 2000).map((p) => `${p.id}:${p.state}@${p.x.toFixed(0)},${p.z.toFixed(0)}${p.seenT < 0.5 ? ' seen' : ''}`).join(' | '))

const page = await open('?scene=pirate-line&nointro')
await page.waitForTimeout(9000)
await page.evaluate(() => { window.__spike.teleport(-40, 418, Math.PI / 2, false); window.__spike.view(0, 0.3, 34); window.__spike.setDust(0.3) })
await page.waitForTimeout(6000)
console.log('start', await page.evaluate(() => JSON.stringify({ ship: window.__spike.shipPos(), storms: window.__spike.storms().on, dust: window.__spike.dust() })))
console.log('line ships', await pir(page)); console.log('wall', await page.evaluate(() => { const s = window.__spike.storms(); return JSON.stringify({ puffs: s.puffs, p0: s.puff0, q: window.__spike.quality() }) }))
await page.screenshot({ path: shotPath('screenshots/q518/world-outside-wall.png') })
// the map: the storm outline and the line ships in sight
await page.evaluate(() => { const s = window.__spike; s.exploreAll(900); s.showMap() })
await page.waitForTimeout(6000)
for (let i = 0; i < 3; i++) { await page.keyboard.press('Minus'); await page.waitForTimeout(2500) }
await page.screenshot({ path: shotPath('screenshots/q518/map.png') })
await page.keyboard.press('KeyM') // (closes the map: the world stands still while it is open)
await page.waitForTimeout(4000)
// (Q750: sail at a line ship and it opens fire; pirate peace is on here, so the shots only show them)
console.log('ship before', await page.evaluate(() => JSON.stringify(window.__spike.shipPos())))
// inside: the rock village
await page.evaluate(() => { window.__spike.teleport(-560, 560, Math.PI * 0.75, false); window.__spike.view(0, 0.25, 22) })
await page.waitForTimeout(12000)
console.log('inside', await page.evaluate(() => JSON.stringify({ pos: window.__spike.shipPos(), s: window.__spike.storms().here, local: window.__spike.dust().local })))
await page.screenshot({ path: shotPath('screenshots/q518/world-inside-storm.png') })
console.log('errors', errors.length ? errors : 'none')
await browser.close()
await server.close()

// Q632: the lighthouse beam stands still while the Logbook is open. ?scene=lighthouse (midnight), reads the beam angle twice 2 s apart
// with the Logbook closed (it turns) and open (it must not), and takes a screenshot of each open frame.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q632-beam.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => [] })
await page.goto(`${base}?scene=lighthouse&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(3000)
const angle = () => page.evaluate(() => window.__spike.lighthouses()[0]?.angle) // (Q785: both lamps are dark now, but the spin timer still runs: the check is about frozen time, not the light
const a0 = await angle(); await page.waitForTimeout(2000); const a1 = await angle()
await page.evaluate(() => window.__spike.openQuests())
await page.waitForTimeout(500)
const bookOpen = await page.evaluate(() => window.__spike.quests().open)
const b0 = await angle(); await page.screenshot({ path: shotPath('screenshots/q632-book-open-a.png') })
await page.waitForTimeout(2000)
const b1 = await angle(); await page.screenshot({ path: shotPath('screenshots/q632-book-open-b.png') })
const turnsClosed = a0 !== a1, stillOpen = b0 === b1
console.log(JSON.stringify({ closed: [a0, a1], open: [b0, b1], turnsClosed, bookOpen, stillOpen, errors }))
await browser.close(); await server.close()
process.exit(turnsClosed && bookOpen && stillOpen && !errors.length ? 0 : 1)

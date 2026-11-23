// Q630: no dust in the BOAT view (Pavel 2026-11-23): ?scene=train-ride in the sailboat, look around (boat view), let the old dust die out
// (dustLife 1.3 s, run on with __spike.advance), then screenshot: screenshots/<date>-q630-boat-nodust.png. Run: CHROME_PATH=<chrome-headless-shell> node tools/q630-dust.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => [] })
await page.goto(`${base}?scene=train-ride&vessel=sailboat&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.evaluate(() => window.__spike.advance(2))
await page.waitForTimeout(2500)
const started = await page.evaluate(() => window.__spike.lookNow(0))
await page.waitForTimeout(12000) // headless ~0.3 s of game per s: about 3 s of game, past the dust's 1.3 s life
const state = await page.evaluate(() => window.__spike.lookState())
await page.screenshot({ path: shotPath('screenshots/q630-boat-nodust.png') })
console.log(JSON.stringify({ started, on: state.on, view: state.view, cutT: state.cutT, errors }))
await browser.close(); await server.close()
process.exit(started !== false && state.on && state.view === 'boat' && !errors.length ? 0 : 1) // (a picture to look at: it fails only when look-around did not start in the boat view)

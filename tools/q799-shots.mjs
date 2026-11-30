// Q799 / Q800 screenshots (the keepers stay at their towers; supply skiffs). Scene `nightwatch-keeper` (seed 1, noon, at the Night Watch's work spot, Walter at stage 3): the keeper standing at the foot of the tower,
// a skiff staged at his mooring with __spike.keeperSkiff, from the ship's view and from a wider look. Writes screenshots/q799/<date>-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q799-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q799', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); sessionStorage.clear() } catch {} })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(`${base}?scene=nightwatch-keeper`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(6000)
console.log('keepers', JSON.stringify(await page.evaluate(() => window.__spike.keepers())))
console.log('skiff', JSON.stringify(await page.evaluate(() => window.__spike.keeperSkiff('sail'))))
await page.waitForTimeout(1500)
await page.screenshot({ path: shotPath('screenshots/q799/keeper-and-skiff-ship-view.png') })
const cam = async (yaw, pitch, dist) => { await page.evaluate(([a, b, c]) => window.__spike.setCam(a, b, c), [yaw, pitch, dist]); await page.waitForTimeout(900) }
await cam(Math.PI, 0.3, 34)
await page.screenshot({ path: shotPath('screenshots/q799/keeper-and-skiff-close.png') })
await cam(Math.PI * 0.75, 0.5, 55)
await page.screenshot({ path: shotPath('screenshots/q799/keeper-and-skiff-wide.png') })
const info = await page.evaluate(() => ({ lh: window.__spike.lighthouses(), k: window.__spike.keepers(), sk: window.__spike.keeperSkiff('sail'), cam: window.__spike.camNow() }))
console.log(JSON.stringify(info))
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

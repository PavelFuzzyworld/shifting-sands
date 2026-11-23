// Q597 (Pavel 2026-11-22: "a reload should put me back to riding in the same car"): rides the express at its end in free sailing, reloads the page, chooses Resume on the main menu
// and checks the boat rides again (screenshots/q597-reload-<before|after>.png). Run: CHROME_PATH=<chrome-headless-shell> node tools/q597-reload.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5597 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => [] })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(`${base}?nointro`)
await page.evaluate(() => localStorage.clear())
await page.goto(`${base}?nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
const td = () => page.evaluate(() => { const d = window.__spike.trainDock(); return { phase: d.phase, slot: d.slot, train: d.train, side: d.side, ride: d.ride } })
const title = () => page.evaluate(() => window.__spike.title())
console.log('title at start', JSON.stringify(await title()))
if ((await title()).up) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500) } // (a new player: New game)
console.log('title after', JSON.stringify(await title()))
console.log('lock', await page.evaluate(() => window.__spike.trainLockNow(0, 6, 1)))
await page.waitForTimeout(500)
console.log('ride', await page.evaluate(() => window.__spike.trainRideNow()))
for (let i = 0; i < 40 && (await td()).phase !== 'riding'; i++) await page.evaluate(() => window.__spike.advance(0.25))
console.log('before', JSON.stringify(await td()))
await page.waitForFunction(() => Object.entries(localStorage).some(([k, v]) => k.includes(":run:") && v.includes("ride")), null, { timeout: 120000 }) // (the run is saved every 5 s of game time; headless runs slow)
await page.screenshot({ path: shotPath('screenshots/q597-reload-before.png') })
console.log('saved run', await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.includes(':run:'))?.[1]))
await page.goto(`${base}?nointro&title`) // (a reload, with the main menu shown as a player sees it: headless browsers skip it)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(2000)
console.log('title on reload', JSON.stringify(await title()))
const rows = (await title()).rows
const k = rows.indexOf('resume')
for (let i = 0; i < k; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150) }
await page.keyboard.press('Enter')
await page.waitForTimeout(3000)
console.log('after', JSON.stringify(await td()), JSON.stringify(await title()))
await page.screenshot({ path: shotPath('screenshots/q597-reload-after.png') })
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

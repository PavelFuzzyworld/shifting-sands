// Q832 screenshots: the map and the Quests menu at the start of a NEW game (intro played through): no lost-camp dots, no uncovered patches.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q832-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q832', { recursive: true })
const server = await createServer({ server: { port: 5232 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&notitle`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(3000)
for (let i = 0; i < 12; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500) }
console.log('camps', JSON.stringify(await page.evaluate(() => window.__spike.scatter?.().camps?.slice(0, 4))))
await page.screenshot({ path: shotPath('screenshots/q832/play.png') })
await page.evaluate(() => window.__spike.showMap())
await page.waitForTimeout(1500)
await page.screenshot({ path: shotPath('screenshots/q832/map.png') })
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
await page.evaluate(() => window.__spike.openQuests())
await page.waitForTimeout(1500)
await page.screenshot({ path: shotPath('screenshots/q832/quests.png') })
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

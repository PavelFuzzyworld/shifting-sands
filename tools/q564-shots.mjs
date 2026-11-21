// Q564 screenshots: the rift scene's minimap and world map with the rift drawn WHITE (to match its fog, Q563).
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5203 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?scene=rift`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(6000)
await page.screenshot({ path: shotPath('screenshots/q564/1-minimap.png'), clip: { x: 0, y: 0, width: 260, height: 260 } })
await page.keyboard.press('m'); await page.waitForTimeout(1500)
await page.screenshot({ path: shotPath('screenshots/q564/2-map.png') })
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

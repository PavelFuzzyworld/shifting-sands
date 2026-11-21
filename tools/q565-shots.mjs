// Q565 screenshots (dev): the world map as discovered, then ` + M (L1 + touchpad on a pad) and the map fully revealed; the minimap revealed too.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5204 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(5000)
await page.keyboard.press('m'); await page.waitForTimeout(1200)
await page.screenshot({ path: shotPath('screenshots/q565/1-map-discovered.png') })
await page.keyboard.down('Backquote'); await page.waitForTimeout(400); await page.keyboard.press('m'); await page.waitForTimeout(200); await page.keyboard.up('Backquote'); await page.waitForTimeout(1200)
await page.screenshot({ path: shotPath('screenshots/q565/2-map-revealed.png') })
await page.keyboard.press('m'); await page.waitForTimeout(1500)
await page.screenshot({ path: shotPath('screenshots/q565/3-minimap-revealed.png'), clip: { x: 0, y: 0, width: 300, height: 300 } })
console.log('open after', JSON.stringify(await page.evaluate(() => window.__spike.map())))
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

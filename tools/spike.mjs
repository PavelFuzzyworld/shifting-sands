// S0 probe: starts vite, opens the page in headless Chromium (swiftshader WebGL), drives a few seconds,
// prints fps / chunk count / console errors, and writes screenshots/s0-spike.png.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
await page.waitForTimeout(6000)
const info = await page.evaluate(() => ({ chunks: window.__spike.chunks(), fps: window.__spike.fps(), pos: window.__spike.shipPos() }))
console.log(JSON.stringify(info), `\nerrors: ${errors.length}`)
errors.slice(0, 10).forEach((e) => console.log(' ', e))
await page.screenshot({ path: shotPath('screenshots/s0-spike.png') })
await browser.close()
await server.close()

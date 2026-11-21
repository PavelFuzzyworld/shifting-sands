// Q549 screenshots: the homecoming-dock scene: the "back home" message first, then the welcome.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?scene=homecoming-dock`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(5000)
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1 }
const talk = () => page.evaluate(() => ({ t: window.__spike.talk(), h: window.__spike.homecoming() }))
let t = await talk(); console.log('1', JSON.stringify({ talk: t.t, aboard: t.h.aboard, home: t.h.home }))
if (!/back home/.test(t.t?.text ?? '')) fail('the message is not first')
await page.screenshot({ path: shotPath('screenshots/q549/1-back-home.png') })
await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(2000)
t = await talk(); console.log('2', JSON.stringify({ talk: t.t, aboard: t.h.aboard, home: t.h.home }))
await page.screenshot({ path: shotPath('screenshots/q549/2-welcome.png') })
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

// Q347 screenshots: the dock-build scene after a timber delivery, then the docking and the docked menu.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(4000)
const vi = Number(process.argv[2] ?? 1)
console.log('deliver', await page.evaluate((v) => window.__spike.deliverAt(v), vi))
await page.waitForTimeout(3000)
const shots = [['1-start', 0], ['2-building', 0], ['3-built', 0], ['4-docking', 0], ['5-docked', 0]]
// The scene runs in game time (60 ticks a second); headless frames are slow, so poll the scene's own clock.
const waitBuild = async (t) => { for (let i = 0; i < 600; i++) { const b = await page.evaluate(() => window.__spike.build()); if (!b || b.t >= t) return b; await page.waitForTimeout(200) } }
let b = await waitBuild(0.8); console.log('build', JSON.stringify(b)); await page.screenshot({ path: shotPath(`screenshots/q347-${shots[0][0]}.png`) })
b = await waitBuild(2.4); console.log('build', JSON.stringify(b)); await page.screenshot({ path: shotPath(`screenshots/q347-${shots[1][0]}.png`) })
b = await waitBuild(3.6); console.log('build', JSON.stringify({ t: b?.t }), JSON.stringify(await page.evaluate(() => window.__spike.fireworks()))); await page.screenshot({ path: shotPath(`screenshots/q347-${shots[2][0]}.png`) })
b = await waitBuild(99); // (ends)
for (let i = 0; i < 600; i++) { const d = await page.evaluate(() => window.__spike.dock()); if (d.phase !== 'idle') break; await page.waitForTimeout(200) }
console.log('dock', JSON.stringify(await page.evaluate(() => { const d = window.__spike.dock(); return { phase: d.phase, vi: d.vi, slot: d.slot } })))
await page.screenshot({ path: shotPath(`screenshots/q347-${shots[3][0]}.png`) })
for (let i = 0; i < 900; i++) { const d = await page.evaluate(() => window.__spike.dock()); if (d.phase === 'docked') break; await page.waitForTimeout(200) }
await page.evaluate(() => window.__spike.endTalk()) // (Q470: the welcome conversation is over)
await page.waitForTimeout(1500)
console.log('dock', JSON.stringify(await page.evaluate(() => { const d = window.__spike.dock(); return { phase: d.phase, vi: d.vi, slot: d.slot } })))
await page.screenshot({ path: shotPath(`screenshots/q347-${shots[4][0]}.png`) })
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

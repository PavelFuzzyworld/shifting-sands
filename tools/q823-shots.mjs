// Q823: the pirate base's ruins (scene 'base-ruins'): far and from the middle, by day. Writes screenshots/q823/<date>-<TAG>-ruins-{far,near}.png (TAG env, default 'after'). Run: TAG=after nice -n 15 node tools/q823-shots.mjs  (CHROME_PATH as in docs/develop.md if needed)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q823', { recursive: true })
const tag = process.env.TAG ?? 'after'
const server = await createServer({ server: { port: 5823 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.warn('pageerror', e.message))
await page.goto(`${base}?scene=base-ruins&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
await page.waitForTimeout(6000)
await page.evaluate(() => window.__spike.view(0, 0.2, 32))
await page.waitForTimeout(1500)
await page.screenshot({ path: shotPath(`screenshots/q823/${tag}-ruins-far.png`) })
const v = await page.evaluate(() => { const b = window.__spike.base().spot; return window.__spike.clearView(b.x, b.y + 8, b.z, { prefer: b.face, stopShort: 26, ignoreNear: 30, pitchPrefer: 0.35, side: 0.3 }) })
console.log('near view', v && { x: v.x, z: v.z, clear: v.clear })
await page.waitForTimeout(3000)
await page.screenshot({ path: shotPath(`screenshots/q823/${tag}-ruins-near.png`) })
const c = await page.evaluate(() => { const b = window.__spike.base().spot; return window.__spike.clearView(b.x, b.y + 4, b.z, { prefer: b.face, stopShort: 8, ignoreNear: 30, pitchPrefer: 0.3, side: 0.3 }) })
console.log('close view', c && { x: c.x, z: c.z, clear: c.clear })
await page.waitForTimeout(3000)
await page.screenshot({ path: shotPath(`screenshots/q823/${tag}-ruins-close.png`) })
await browser.close(); await server.close()

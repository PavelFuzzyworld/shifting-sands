// Q826 screenshots (the opening's storm: the wall stays in front of the camera, the scene goes dark brown, the brown-out): desktop 1280x720.
// Writes screenshots/q826/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q826-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q826', { recursive: true })
const server = await createServer({ server: { port: 5826 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q826')) { localStorage.clear(); sessionStorage.setItem('q826', '1') } } catch {} })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
await page.goto(`${base}?seed=1&notitle&opening`)
await page.waitForFunction(() => window.__spike?.openingPhase?.(), null, { timeout: 180000 })
await page.waitForTimeout(2500)
for (const [phase, u, name] of [['storm', 0.3, 'u30'], ['storm', 0.5, 'u50'], ['storm', 0.8, 'u80'], ['storm', 0.83, 'u83'], ['storm', 0.9, 'u90'], ['storm', 0.999, 'u100'], ['trash', 0.1, 'brownout']]) {
  await page.evaluate(([p, k]) => window.__spike.openingSeek(p, k), [phase, u])
  await page.waitForTimeout(500)
  const info = await page.evaluate(() => window.__spike.openingPhase())
  console.log(name, JSON.stringify({ phase: info?.phase, u: info?.u, cover: info?.cover, storm: info?.storm }))
  await page.screenshot({ path: shotPath(`screenshots/q826/${name}.png`) })
}
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

// Q372: times the startup steps (the loading screen's step marks) and shoots the loading screen a few times while it runs.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/load-probe.mjs [out-dir]   (pictures: <out-dir>/load-<ms>.png, default screenshots/loading)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const out = process.argv[2] ?? 'screenshots/loading'
mkdirSync(out, { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
await page.addInitScript(() => { navigator.getGamepads = () => [] })
const t0 = Date.now()
await page.goto(`${base}?x=1&nointro`)
const shots = []
while (!(await page.evaluate(() => !!window.__spike?.loadMarks)) || shots.length < 1) {
  const ms = Date.now() - t0
  if (ms > 60000) break
  if (ms > 800 && (!shots.length || ms - shots[shots.length - 1] > 1500)) { await page.screenshot({ path: shotPath(`${out}/load-${String(ms).padStart(5, '0')}.png`) }); shots.push(ms) }
  await page.waitForTimeout(100)
}
console.log('game ready after', Date.now() - t0, 'ms; shots at', shots.join(', '))
console.log(JSON.stringify(await page.evaluate(() => window.__spike.loadMarks())))
await browser.close()
await server.close()

// Q436 screenshots: the docking scene's camera shots and cuts. The opening shot, the closing shot after the cut, the view right after Skip (a cut, not a jump),
// the undocking's opening shot, and the view right after an undocking is skipped (behind the ship). Each line also logs the camera (yaw, pitch, distance) per frame
// around the cut, so a jump would show as a slow glide in the numbers. -> screenshots/q436-*.png. Run: CHROME_PATH=<headless chrome> node tools/q436-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
page.on('pageerror', (e) => errors.push(e.message))
await page.addInitScript(() => { navigator.getGamepads = () => [] })
await page.goto(`${base}?scene=dock-approach`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.evaluate(() => window.__spike.advance(1))
await page.waitForTimeout(1000)
const d = () => page.evaluate(() => { const x = window.__spike.dock(); return { phase: x.phase, cam: Object.fromEntries(Object.entries(x.cam).map(([k, v]) => [k, +v.toFixed(2)])), sim: { x: +x.sim.x.toFixed(1), z: +x.sim.z.toFixed(1) } } })
const shot = async (name) => { console.log(name, JSON.stringify(await d())); await page.screenshot({ path: shotPath(`screenshots/q436-${name}.png`) }) }

// 1) docking: the opening shot, then the closing one after the cut
console.log('dockNow', await page.evaluate(() => window.__spike.dockNow()))
await page.waitForTimeout(400)
await shot('docking-open')
await page.waitForFunction(() => window.__spike.dock().phase !== 'docking' || window.__spike.dock().cam.distance > 23, null, { timeout: 60000 }) // (the closing shot starts 32 m out)
await page.waitForTimeout(200)
await shot('docking-close')
// 2) a second docking, skipped during its opening shot: the cut to the docked view
await page.goto(`${base}?scene=dock-approach`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.evaluate(() => window.__spike.advance(1))
await page.waitForTimeout(800)
await page.evaluate(() => window.__spike.dockNow())
await page.waitForTimeout(300)
await shot('skip-before')
await page.evaluate(() => window.__spike.skipDock())
for (let i = 0; i < 4; i++) { await page.waitForTimeout(120); console.log(' after skip', JSON.stringify(await d())) }
await shot('skip-after')
// 3) undocking: the opening shot, then Skip: straight behind the ship
await page.waitForTimeout(1500)
console.log('undockNow', await page.evaluate(() => window.__spike.undockNow()))
await page.waitForTimeout(400)
await shot('undock-open')
await page.evaluate(() => window.__spike.skipDock())
for (let i = 0; i < 4; i++) { await page.waitForTimeout(120); console.log(' after undock skip', JSON.stringify(await d())) }
await shot('undock-skip-after')
console.log('errors', errors.length, errors.slice(0, 5))
await browser.close(); await server.close()

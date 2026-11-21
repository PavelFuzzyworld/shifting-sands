// Broken dock screenshots (2026-11-20): an unbuilt dock site is a broken dock (no lumber piles), and every dock has its own gate in the wall. Free sailing, seed 1, the camera beside the first unbuilt site.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro&notitle`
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
const all = await page.evaluate(() => window.__spike.sites())
const wantBuilt = process.argv[2] === 'built' // (`node tools/broken-dock-shots.mjs built`: the built docks instead, shots dock-gate-N.png)
const open = all.flatMap((v) => v.sites.filter((s) => s.built === wantBuilt).map((s) => ({ vi: v.vi, ...s })))
console.log(wantBuilt ? 'built docks' : 'unbuilt sites', open.length)
let n = 0
for (const st of open.slice(0, 2)) {
  // the ship off the quay's end, looking back along the quay at the site
  const x = st.root.x + st.out[0] * (wantBuilt ? 16 : 30) + st.along[0] * (wantBuilt ? 9 : 12), z = st.root.z + st.out[1] * (wantBuilt ? 16 : 30) + st.along[1] * (wantBuilt ? 9 : 12) // (off the pier's line, so the sail does not hide the site's gate in the wall)
  await page.evaluate(([x, z, h]) => window.__spike.teleport(x, z, h, false), [x, z, Math.atan2(st.out[0], st.out[1])])
  await page.waitForTimeout(3000)
  await page.keyboard.press('Backspace') // (a first sight of the village plays its cinematic)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath(`screenshots/${wantBuilt ? 'dock-gate' : 'broken-dock'}-${++n}.png`) })
  // and from above, the ship beside the wall: the pier through the gate meeting the walkway inside
  await page.evaluate(([x, z, h]) => { window.__spike.teleport(x, z, h, false); window.__spike.topDown() }, [st.root.x + st.out[0] * 7 + st.along[0] * 9, st.root.z + st.out[1] * 7 + st.along[1] * 9, Math.atan2(st.along[0], st.along[1])])
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath(`screenshots/${wantBuilt ? 'dock-gate' : 'broken-dock'}-${n}-above.png`) })
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

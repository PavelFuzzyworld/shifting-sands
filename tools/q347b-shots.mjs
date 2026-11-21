// Q347 slice 2 screenshots: each action scene in a fresh page (board, home + fireworks, shout, timber) and a big fireworks show.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5196 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const only = process.argv.slice(2)
async function fresh() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(url)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(4000)
  await page.evaluate(() => window.__spike.exploreAll(6000))
  return page
}
const waitVig = async (page, t) => { for (let i = 0; i < 900; i++) { const v = await page.evaluate(() => window.__spike.vig()); if (!v || v.t >= t) return v; await page.waitForTimeout(150) } }
for (const kind of ['board', 'home', 'shout', 'fireworks']) {
  if (only.length && !only.includes(kind)) continue
  const page = await fresh()
  if (kind === 'fireworks') {
    await page.evaluate(() => { window.__spike.fireworksNow(0, true); window.__spike.fireworksView(0) })
    for (let i = 0; i < 300; i++) { const f = await page.evaluate(() => window.__spike.fireworks()); if (f.sparks > 300) break; await page.waitForTimeout(150) }
    console.log(kind, JSON.stringify(await page.evaluate(() => window.__spike.fireworks())))
    await page.screenshot({ path: shotPath('screenshots/q347b-fireworks.png') })
    await page.evaluate(() => window.__spike.setTime ? window.__spike.setTime(22 * 3600) : 0)
    await page.context().close(); continue
  }
  const ok = await page.evaluate((k) => window.__spike.sceneNow(k, 1), kind)
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__spike.vig())); i++) await page.waitForTimeout(150) // (boarding waits for the offer)
  let v = await waitVig(page, 0.05)
  console.log(kind, 'started', ok, JSON.stringify(v))
  v = await waitVig(page, kind === 'home' ? 2.2 : kind === 'board' ? 0.7 : 1.9)
  console.log(kind, JSON.stringify(v), JSON.stringify(await page.evaluate(() => window.__spike.fireworks())))
  await page.screenshot({ path: shotPath(`screenshots/q347b-${kind}.png`) })
  if (kind === 'home') { for (let i = 0; i < 300; i++) { const f = await page.evaluate(() => window.__spike.fireworks()); if (f.sparks > 100) break; await page.waitForTimeout(150) } ; await page.screenshot({ path: shotPath('screenshots/q347b-home-fireworks.png') }) }
  for (let i = 0; i < 300 && await page.evaluate(() => !!window.__spike.vig()); i++) await page.waitForTimeout(150)
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath(`screenshots/q347b-${kind}-after.png`) })
  console.log(kind, 'after dock', JSON.stringify(await page.evaluate(() => { const d = window.__spike.dock(); return { phase: d.phase, slot: d.slot } })))
  await page.context().close()
}
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

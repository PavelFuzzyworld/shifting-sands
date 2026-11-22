// Q505 screenshots: the Harbour master's list (Ships is a row), the Ships screen (100% off; a hold-list screen since Q584), the list after taking the large ship (T4: the large pirate band comes out),
// a reload keeps the ship, the Inn with the travellers, and the touch layout (the Back / Sail button). Writes screenshots/q505/*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q505-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q505', { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport = { width: 1280, height: 720 }, ctx0) => {
  const ctx = ctx0 ?? await browser.newContext({ viewport })
  if (!ctx0) await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q505')) { localStorage.clear(); sessionStorage.setItem('q505', '1') } } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return page
}
const pir = (page) => page.evaluate(() => window.__spike.pirates().ships.map((p) => `${p.id}:${p.hull}:${p.state}`).join(' '))

{
  const page = await open('?seed=1&nointro')
  await page.waitForTimeout(3000)
  console.log('docked', await page.evaluate(() => window.__spike.dockedNow(0, 0)))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/q505/top.png') })
  await page.evaluate(() => window.__spike.dockRow('harbour'))
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath('screenshots/q505/harbour.png') })
  await page.evaluate(() => window.__spike.dockRow('ships'))
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath('screenshots/q505/ships.png') })
  console.log('pirates before', await pir(page))
  await page.evaluate(() => window.__spike.dockRow('shipT4'))
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/q505/ships-after-t4.png') })
  console.log('vessel', JSON.stringify(await page.evaluate(() => { const v = window.__spike.vessel(); return { vessel: v.vessel, saved: v.saved } })))
  console.log('pirates after T4', await pir(page))
  await page.evaluate(() => window.__spike.dockRow('back'))
  await page.evaluate(() => window.__spike.dockRow('back'))
  await page.evaluate(() => window.__spike.dockRow('inn'))
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath('screenshots/q505/inn.png') })
  // reload: the large ship is kept
  await page.reload()
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(3000)
  console.log('after reload', JSON.stringify(await page.evaluate(() => { const v = window.__spike.vessel(); return { vessel: v.vessel, saved: v.saved } })), await pir(page))
  await page.evaluate(() => window.__spike.dockedNow(0, 0))
  await page.evaluate(() => { window.__spike.dockRow('harbour'); window.__spike.dockRow('ships'); window.__spike.dockRow('shipT1') })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/q505/back-to-t1.png') })
  console.log('after T1', JSON.stringify(await page.evaluate(() => window.__spike.vessel().vessel)), await pir(page))
  await page.context().close()
}

{
  const page = await open('?seed=1&nointro&touch', { width: 800, height: 330 })
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__spike.dockedNow(0, 0))
  await page.waitForTimeout(1200)
  await page.screenshot({ path: shotPath('screenshots/q505/touch-top.png') })
  await page.evaluate(() => { window.__spike.dockRow('harbour'); window.__spike.dockRow('ships') })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: shotPath('screenshots/q505/touch-ships.png') })
  await page.context().close()
}

console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

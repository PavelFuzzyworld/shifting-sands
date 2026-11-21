// Q550 screenshots: (1) the step-off message at a docking, (2) a traveller waiting at a pier, (3) a traveller riding a trader's deck, (4) the "made it home" toast.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1 }
async function open(scene) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?scene=${scene}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(5000)
  return page
}

// 1. the step-off message (dock of village 1; the traveller aboard is of another village)
let page = await open('homecoming-dock')
await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(1500)
await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(500)
const ok = await page.evaluate(() => window.__spike.stepOffNow())
await page.waitForTimeout(14000)
let t = await page.evaluate(() => ({ talk: window.__spike.talk(), riders: window.__spike.riders() }))
console.log('1', JSON.stringify(t))
if (!ok || !/own way home/.test(t.talk?.text ?? '')) fail('no step-off message')
await page.screenshot({ path: shotPath('screenshots/q550/1-step-off-message.png') })
await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(1500)
await page.context().close()

// 3. riding a trader (scene with a berthed trader at village 1's berth), then 4. home
page = await open('homecoming-whole')
const info = await page.evaluate(() => { const h = window.__spike.homecoming(); return { homes: h.homes } })
const id = info.homes.findIndex((v) => v === 1)
// 2. waiting at the pier: two travellers wait at village 1; the ship lies 14 m off its pier end
const ids = info.homes.map((v, i) => [v, i]).filter(([v]) => v === 1).map(([, i]) => i)
await page.evaluate(([a, b]) => window.__spike.setRiders([[a, 1], [b, 1]], []), ids)
const pier = (await page.evaluate(() => window.__spike.homecoming().piers))[1]
console.log('pier', JSON.stringify(pier))
await page.evaluate((p) => window.__spike.teleport(p.x - 6, p.z + 6, Math.atan2(6, -6)), pier)
await page.evaluate(() => window.__spike.setCam(Math.atan2(6, -6) + Math.PI, 0.35, 12))
await page.waitForTimeout(2500)
await page.screenshot({ path: shotPath('screenshots/q550/2-waiting-at-pier.png') })
await page.evaluate(() => window.__spike.setRiders([], []))
await page.evaluate((id) => window.__spike.setRiders([], [[id, 0, 0, 1]]), id)
await page.waitForTimeout(500)
const sh = (await page.evaluate(() => window.__spike.riders())).ships[0]
console.log('ship', JSON.stringify(sh))
await page.evaluate((s) => window.__spike.teleport(s.x + 10, s.z - 10, 0), sh)
await page.evaluate(() => window.__spike.setCam(3.9, 0.4, 18))
await page.waitForTimeout(2500)
console.log('3', JSON.stringify(await page.evaluate(() => window.__spike.riders())))
await page.screenshot({ path: shotPath('screenshots/q550/3-riding-a-trader.png') })
await page.evaluate(() => window.__spike.ridersStep()); await page.waitForTimeout(800)
t = await page.evaluate(() => window.__spike.riders()); console.log('4', JSON.stringify(t))
if (!t.home.includes(id)) fail('the rider did not get home')
await page.screenshot({ path: shotPath('screenshots/q550/4-home-toast.png') })
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

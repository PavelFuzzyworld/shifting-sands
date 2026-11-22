// Q608 screenshots: room for people and room for cargo are separate. The Logbook's Inventory / Crew / Ship tabs on the large ship (desktop and phone), Pavel's case (the large ship's hold full
// of lumber, a stranded traveller in reach: Take aboard is offered), the no-room hint (the sailboat: every seat and the hold taken, lumber aboard), and the large ship's deck with only the captain.
// node tools/q608-shots.mjs -> screenshots/q608/ (dated names).
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5208 }, logLevel: 'error' })
await server.listen()
const root = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const url = (vessel) => `${root}?seed=1&nointro&notitle&vessel=${vessel}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (opts, vessel) => {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto(url(vessel))
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(4000)
  return { ctx, page }
}
/** Puts the ship beside camp `id` (8 m east of it, stopped) and lets a moment pass. */
const besideCamp = async (page, id) => {
  await page.evaluate((id) => { const s = window.__spike.stranded().sites.find((t) => t.id === id); window.__spike.teleport(s.x + 8, s.z, 0); window.__spike.setSpeed(0); window.__spike.advance(0.3); window.__spike.view(-Math.PI / 2, 0.45, 26) }, id)
  await page.waitForTimeout(2500)
}

// 1. The Logbook tabs, desktop and phone (the large ship, 2 travellers aboard, 3 loads of lumber).
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 800, height: 330 }, hasTouch: true, isMobile: true }]]) {
  const { ctx, page } = await open(opts, 'shipLarge')
  await page.evaluate(() => { window.__spike.setRescued(2); window.__spike.setTimber(3); window.__spike.setSpeed(0) })
  await page.keyboard.press('q'); await page.waitForTimeout(800)
  /** Steps the Logbook's tabs (Right) until `tab` is up (it may open on another tab, e.g. a new Almanac entry). */
  const toTab = async (tab) => { for (let i = 0; i < 8 && (await page.evaluate(() => window.__spike.quests().page)) !== tab; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300) } await page.waitForTimeout(700) }
  await toTab('inventory'); await page.screenshot({ path: shotPath(`screenshots/q608/${name}-1-inventory.png`) })
  await toTab('personnel'); await page.screenshot({ path: shotPath(`screenshots/q608/${name}-2-crew.png`) })
  await toTab('ship'); await page.screenshot({ path: shotPath(`screenshots/q608/${name}-3-ship.png`) })
  await ctx.close()
}

// 2. Pavel's case: the large ship, its hold full of lumber (8 loads), no traveller aboard, a camp in reach: Take aboard is offered.
{
  const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } }, 'shipLarge')
  await page.evaluate(() => { window.__spike.setRescued(0); window.__spike.setTimber(8) })
  const far = await page.evaluate(() => { const ps = window.__spike.pirates().ships, d = (t) => Math.min(...ps.map((p) => Math.hypot(p.x - t.x, p.z - t.z)), 1e9); return [...window.__spike.stranded().sites].sort((a, b) => d(b) - d(a))[0].id }) // (the camp farthest from every pirate: a fight would hide the offer)
  await besideCamp(page, far)
  console.log('large ship, hold full of lumber:', JSON.stringify(await page.evaluate(() => ({ hint: window.__spike.stranded().hint ?? 'none', fight: !!window.__spike.fight() }))))
  await page.screenshot({ path: shotPath('screenshots/q608/desktop-4-full-of-lumber-take-aboard.png') })
  // 3. The deck: only the captain (the working spots are unassigned).
  await page.evaluate(() => { window.__spike.teleport(0, 0, 0); window.__spike.setSpeed(0); window.__spike.advance(0.3); window.__spike.view(Math.PI - 0.6, 0.38, 15) })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath('screenshots/q608/desktop-6-deck-captain-only.png') })
  await ctx.close()
}

// 4. The no-room hint: the sailboat (4 seats, 8 units) with all but one traveller aboard (the overflow in the hold) and 3 loads of lumber: no seat and no unit left.
{
  const { ctx, page } = await open({ viewport: { width: 1280, height: 720 } }, 'sailboat')
  const n = await page.evaluate(() => window.__spike.stranded().sites.length)
  await page.evaluate((n) => { window.__spike.setRescued(n - 1); window.__spike.setTimber(3) }, n)
  await besideCamp(page, n - 1)
  console.log(`sailboat, ${n - 1} aboard + 3 loads:`, JSON.stringify(await page.evaluate(() => ({ hint: window.__spike.stranded().hint ?? 'none', rescued: window.__spike.stranded().rescued.length }))))
  await page.screenshot({ path: shotPath('screenshots/q608/desktop-5-no-room-hint.png') })
  await ctx.close()
}

console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

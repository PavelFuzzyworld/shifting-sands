// Q366 screenshots of the sail logos: a fleet sail boat close up (crew-harbor's line-up), the player's sails from astern and ahead, the dock menu's logo
// row and the logo screen after stepping the emblem and the colour, the logo screen driven by keys (Q591), and the map's village logos. Writes screenshots/logos/*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/logo-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/logos', { recursive: true })
const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport = { width: 1280, height: 720 }) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return page
}

// 1. The line-up's sail boat (crew-harbor: L4), from its port and starboard sides.
{
  const page = await open('?scene=crew-harbor&auto')
  await page.evaluate(() => window.__spike.advance(1))
  await page.evaluate(() => window.__spike.setControls(false))
  const boat = (await page.evaluate(() => window.__spike.fleet())).find((f) => f.hull === 'sail')
  console.log('sail boat', JSON.stringify(boat))
  for (const [label, yaw] of [['skiff-a', 0.3], ['skiff-b', 1.9], ['skiff-c', 3.4], ['skiff-d', 5.0]]) {
    await page.evaluate(([b, y]) => { window.__spike.focus(b.x, b.y + 3, b.z); window.__spike.view(y, 0.15, 9) }, [boat, yaw])
    await page.waitForTimeout(2000)
    await page.screenshot({ path: shotPath(`screenshots/logos/${label}.png`) })
  }
  await page.context().close()
}

if (process.env.ONLY_SKIFF) { await browser.close(); await server.close(); process.exit(0) }

// 2. Free sailing, docked at home: the village menu (with the logo row), the logo screen, and after stepping emblem and colour.
{
  const page = await open('?seed=1')
  await page.waitForTimeout(3000)
  console.log('docked', await page.evaluate(() => window.__spike.dockedNow(0, 0)))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/logos/menu.png') })
  await page.evaluate(() => window.__spike.dockRow('logo'))
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath('screenshots/logos/logo-screen.png') })
  const before = await page.evaluate(() => window.__spike.logos())
  await page.evaluate(() => { window.__spike.dockRow('logoIcon'); window.__spike.dockRow('logoIcon'); window.__spike.dockRow('logoColour') })
  await page.waitForTimeout(800)
  await page.screenshot({ path: shotPath('screenshots/logos/logo-stepped.png') })
  const after = await page.evaluate(() => window.__spike.logos())
  console.log('logos', JSON.stringify(before), '->', JSON.stringify(after.player))
  await page.context().close()
}

// 2b. Q591 slice 3: the logo screen with real keys: Right / Left step the emblem (value row), Enter steps it forward at once, Backspace / Esc do nothing (no Circle-back),
//     Down to Back and HOLD Enter returns to the Harbour master. Also the pad's glyphs at 852 x 393. Headless runs ~8 fps and the hold counts game frames: hold long.
for (const [name, w, h, q] of [['keys-1280', 1280, 720, ''], ['pad-852', 852, 393, '&pad=playstation']]) {
  const page = await open(`?seed=1${q}`, { width: w, height: h })
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__spike.dockedNow(0, 0))
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.__spike.dockRow('harbour'))
  await page.evaluate(() => window.__spike.dockRow('logo'))
  await page.waitForTimeout(1200)
  const logo0 = await page.evaluate(() => window.__spike.logos().player)
  const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(600) }
  await key('ArrowRight'); const logo1 = await page.evaluate(() => window.__spike.logos().player)
  await key('ArrowLeft'); const logo2 = await page.evaluate(() => window.__spike.logos().player)
  await key('Enter'); const logo3 = await page.evaluate(() => window.__spike.logos().player)
  await page.screenshot({ path: shotPath(`screenshots/logos/q591-${name}-logo.png`) })
  await key('Backspace'); await key('Escape')
  const stay = (await page.evaluate(() => window.__spike.visit())).screen
  await key('ArrowDown'); await key('ArrowDown')
  await page.keyboard.down('Enter'); await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath(`screenshots/logos/q591-${name}-back-ring.png`) })
  await page.waitForTimeout(5000); await page.keyboard.up('Enter'); await page.waitForTimeout(600)
  const after = (await page.evaluate(() => window.__spike.visit())).screen
  console.log(name, 'icon', logo0.icon, '->', logo1.icon, '->', logo2.icon, '-> Enter', logo3.icon, '| after Backspace + Esc:', stay, '| after holding Back:', after)
  if (logo1.icon === logo0.icon || logo2.icon !== logo0.icon || logo3.icon === logo0.icon || stay !== 'logo' || after !== 'harbour') errors.push(`${name}: the logo screen's keys misbehaved`)
  await page.context().close()
}

// 3. The touch layout of the logo screen (800 x 330).
{
  const page = await open('?seed=1&touch', { width: 800, height: 330 })
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__spike.dockedNow(0, 0))
  await page.evaluate(() => window.__spike.dockRow('logo'))
  await page.waitForTimeout(1200)
  await page.screenshot({ path: shotPath('screenshots/logos/logo-screen-touch.png') })
  await page.context().close()
}

// 4. The map with every village found: each village's logo by its house.
{
  const page = await open('?seed=1')
  await page.waitForTimeout(3000)
  await page.evaluate(() => { window.__spike.exploreAll(4000); window.__spike.showMap(true) })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/logos/map.png') })
  await page.context().close()
}

console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

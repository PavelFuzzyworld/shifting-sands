// Q583 screenshots: the village HOLD LIST (rows with names, notes and a description box, Cross glyph on every row, the ring filling on the focused one) on desktop (1280x720, 852x393; keyboard, and a PlayStation pad via &pad=playstation) and touch (800x330, 844x390).
// Per size: the top screen (focus + description), the ring half filled, the Harbour master with Repair and its price, the Mayor with a greyed row (lumber asked, "waiting").
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q583-shots.mjs [name-fragment]. Output: screenshots/q583/<date>-<size>-<what>.png
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q583', { recursive: true })
const server = await createServer({ server: { port: 5583 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const runs = [['d1280x720-keys', 1280, 720, ''], ['d1280x720-pad', 1280, 720, '&pad=playstation'], ['d852x393-keys', 852, 393, ''], ['d852x393-pad', 852, 393, '&pad=playstation'], ['t800x330', 800, 330, '&touch'], ['t844x390', 844, 390, '&touch']]
const only = process.argv[2], errors = []
const open = async (w, h, query) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); sessionStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return { ctx, page }
}
const visit = (page) => page.evaluate(() => window.__spike && window.__spike.visit())
for (const [name, w, h, q] of runs.filter(([n]) => !only || n.includes(only))) {
  const touch = q.includes('touch'), shot = (page, n) => page.screenshot({ path: shotPath(`screenshots/q583/${name}-${n}.png`) })
  {
    const { ctx, page } = await open(w, h, `?scene=village-harbour${q}`)
    await page.evaluate(() => window.__spike.advance(1))
    await page.waitForFunction(() => window.__spike && window.__spike?.visit().dialUp, null, { timeout: 90000, polling: 100 })
    await page.waitForTimeout(touch ? 1800 : 1200)
    console.log(name, 'top', JSON.stringify(await visit(page)))
    await shot(page, 'top')
    // Harbour master is a PRESS row (Q679): keyboard / pad: ArrowDown to it, Enter down; touch: a finger down on its row; the screen changes at once
    const down = async (id) => {
      if (touch) { const i = (await visit(page)).choices.findIndex((c) => c.id === id), r = await page.evaluate((k) => window.__spike.visitRowRect(k), i); await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2); await page.mouse.down() }
      else { for (let k = 0; k < 6 && (await visit(page)).focus !== id; k++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150) } if (id === 'harbour') await shot(page, 'focus-harbour'); await page.keyboard.down('Enter') }
    }
    const up = () => touch ? page.mouse.up() : page.keyboard.up('Enter')
    await down('harbour')
    await page.waitForFunction(() => window.__spike && window.__spike?.visit().screen === 'harbour', null, { timeout: 120000, polling: 50 })
    await up()
    await page.waitForTimeout(1000)
    console.log(name, 'harbour', JSON.stringify(await visit(page)))
    await shot(page, 'harbour')
    // the ring half filled on Repair (still HELD, Q679): a damaged hull and some coins first
    await page.evaluate(() => { window.__spike.setHull(5); window.__spike.earn('bounty', 100) }); await page.waitForTimeout(300)
    await down('repair')
    await page.waitForFunction(() => window.__spike && (window.__spike?.visit().progress ?? 0) >= 0.4, null, { timeout: 120000, polling: 20 })
    await shot(page, 'ring-half'); console.log(name, 'ring', JSON.stringify(await visit(page)))
    await up() // (early release: nothing is repaired)
    await page.waitForTimeout(500)
    await ctx.close()
  }
  {
    const { ctx, page } = await open(w, h, `?seed=1&nointro${q}`)
    await page.waitForTimeout(3000)
    await page.evaluate(() => window.__spike.exploreAll(6000))
    await page.evaluate(() => window.__spike.shoutAt(1, [], 0))
    await page.waitForFunction(() => window.__spike && window.__spike?.visit().dialUp, null, { timeout: 180000, polling: 100 })
    await page.evaluate(() => window.__spike.dockRow('mayor')); await page.waitForTimeout(800)
    await page.evaluate(() => window.__spike.dockRow('task')); await page.waitForTimeout(1500)
    for (let i = 0; i < 8 && await page.evaluate(() => window.__spike.talk() !== null); i++) { await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) }
    await page.waitForFunction(() => window.__spike && window.__spike?.visit().dialUp, null, { timeout: 90000, polling: 100 })
    await page.waitForTimeout(1000)
    console.log(name, 'mayor', JSON.stringify(await visit(page)))
    await shot(page, 'mayor-greyed')
    await ctx.close()
  }
  console.log(name, 'done')
}
console.log(errors.length ? `ERRORS: ${errors.slice(0, 8).join('; ')}` : 'no page errors')
await browser.close(); await server.close()

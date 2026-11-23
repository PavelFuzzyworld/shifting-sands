// Q584 screenshots: the Harbour master's SHIPS screen and the TRAIN MENU as hold lists (rows with notes, a description box / touch card, the Cross glyph and its ring on the focused row), desktop (1280x720 keys, 852x393 pad)
// and touch (800x330, 932x430). Per size: Ships (focus + description), the ring half filled on a ship, the screen after the switch, Back to the Harbour master; the train menu (Undock focused), the ring half filled on Undock, then the undocking.
// Q591 slice 4: also the Ships screen from the dinghy (five rows: all four tiers and Back), T4 held, then the screen from T4 (the current tier hidden).
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q584-shots.mjs [name-fragment]. Output: screenshots/q584/<date>-<size>-<what>.png
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q584', { recursive: true })
const server = await createServer({ server: { port: 5584 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const runs = [['d1280x720-keys', 1280, 720, ''], ['d852x393-pad', 852, 393, '&pad=playstation'], ['t800x330', 800, 330, '&touch'], ['t932x430', 932, 430, '&touch']]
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
const tdock = (page) => page.evaluate(() => { const t = window.__spike.trainDock(); return { phase: t.phase, list: t.list } })
/** Holds the row with id `id` (touch: a finger on it; keys / pad: arrows to it, Enter down) until `progress` >= `upTo` (or the hold completes when upTo > 1). */
async function holdRow(page, touch, id, focusOf, rectOf, progressOf) {
  if (touch) { const r = await rectOf(id); await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2); await page.mouse.down() }
  else { for (let k = 0; k < 8 && (await focusOf()) !== id; k++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150) } await page.keyboard.down('Enter') }
}
const release = (page, touch) => touch ? page.mouse.up() : page.keyboard.up('Enter')
for (const [name, w, h, q] of runs.filter(([n]) => !only || n.includes(only))) {
  const touch = q.includes('touch'), shot = (page, n) => page.screenshot({ path: shotPath(`screenshots/q584/${name}-${n}.png`) })
  { // the Ships screen
    const { ctx, page } = await open(w, h, `?scene=village-harbour${q}`)
    await page.evaluate(() => window.__spike.advance(1))
    await page.waitForFunction(() => window.__spike && window.__spike?.visit().dialUp, null, { timeout: 90000, polling: 100 })
    await page.evaluate(() => { window.__spike.dockRow('harbour'); window.__spike.dockRow('ships') })
    await page.waitForTimeout(touch ? 1800 : 1200)
    const v0 = await visit(page); console.log(name, 'ships', JSON.stringify(v0), JSON.stringify(await page.evaluate(() => window.__spike.vessel().vessel)))
    await shot(page, 'ships')
    const pick = v0.choices.find((c) => c.enabled && c.id.startsWith('shipT'))?.id
    await holdRow(page, touch, pick, async () => (await visit(page)).focus, async (id) => { const i = (await visit(page)).choices.findIndex((c) => c.id === id); return page.evaluate((k) => window.__spike.visitRowRect(k), i) })
    await page.waitForFunction(() => window.__spike && (window.__spike?.visit().progress ?? 0) >= 0.4, null, { timeout: 120000, polling: 20 })
    await shot(page, 'ships-ring-half')
    await page.waitForFunction((p) => window.__spike && window.__spike.vessel().vessel === ({ shipT1: 'sailboat', shipT2: 'shipSmall', shipT3: 'ship', shipT4: 'shipLarge' })[p], pick, { timeout: 120000, polling: 50 })
    await release(page, touch)
    await page.waitForTimeout(1500)
    console.log(name, 'after switch', JSON.stringify(await visit(page)), JSON.stringify(await page.evaluate(() => window.__spike.vessel().vessel)))
    await shot(page, 'ships-after')
    await page.evaluate(() => window.__spike.dockRow('back')); await page.waitForTimeout(800)
    console.log(name, 'back', JSON.stringify(await visit(page)))
    await shot(page, 'back-harbour')
    await ctx.close()
  }
  { // Q591 slice 4: the Ships screen from the dinghy: all four tiers and Back = five rows (touch: two columns on a short screen); hold T4, the last tier (on touch in the second column)
    const { ctx, page } = await open(w, h, `?scene=village-harbour&vessel=dinghy${q}`)
    await page.evaluate(() => window.__spike.advance(1))
    await page.waitForFunction(() => window.__spike && window.__spike?.visit().dialUp, null, { timeout: 90000, polling: 100 })
    await page.evaluate(() => { window.__spike.dockRow('harbour'); window.__spike.dockRow('ships') })
    await page.waitForTimeout(touch ? 1800 : 1200)
    const v0 = await visit(page); console.log(name, 'dinghy ships', JSON.stringify(v0), JSON.stringify(await page.evaluate(() => window.__spike.vessel().vessel)))
    if (v0.choices.length !== 5) errors.push(`${name}: the dinghy's Ships screen has ${v0.choices.length} rows, not 5`)
    await shot(page, 'ships-dinghy')
    await holdRow(page, touch, 'shipT4', async () => (await visit(page)).focus, async (id) => { const i = (await visit(page)).choices.findIndex((c) => c.id === id); return page.evaluate((k) => window.__spike.visitRowRect(k), i) })
    await page.waitForFunction(() => window.__spike && (window.__spike?.visit().progress ?? 0) >= 0.4, null, { timeout: 120000, polling: 20 })
    await shot(page, 'ships-dinghy-ring-half')
    await page.waitForFunction(() => window.__spike && window.__spike.vessel().vessel === 'shipLarge', null, { timeout: 120000, polling: 50 })
    await release(page, touch)
    await page.waitForTimeout(1500)
    const v1 = await visit(page); console.log(name, 'dinghy after switch', JSON.stringify(v1))
    if (v1.choices.length !== 4 || v1.choices.some((c) => c.id === 'shipT4')) errors.push(`${name}: after the switch to T4 the Ships screen shows ${JSON.stringify(v1.choices.map((c) => c.id))}`)
    await shot(page, 'ships-dinghy-after')
    await ctx.close()
  }
  { // the train menu
    const { ctx, page } = await open(w, h, `?scene=train-dock-menu${q}`)
    await page.waitForFunction(() => window.__spike && window.__spike.trainDock().phase === 'locked', null, { timeout: 120000, polling: 100 })
    await page.waitForTimeout(touch ? 2000 : 1500)
    console.log(name, 'train', JSON.stringify(await tdock(page)))
    await shot(page, 'train')
    if (!touch) { await page.keyboard.press('ArrowUp'); await page.waitForTimeout(300); await page.keyboard.press('Backspace'); await page.waitForTimeout(300); console.log(name, 'train after Up + Backspace (must stay locked)', JSON.stringify(await tdock(page))); await shot(page, 'train-greyed-focus') }
    await holdRow(page, touch, 'undock', async () => { const t = await tdock(page); return t.list.rows[t.list.focus]?.id }, async (id) => { const t = await tdock(page); return page.evaluate((k) => window.__spike.trainRowRect(k), t.list.rows.findIndex((r) => r.id === id)) })
    await page.waitForFunction(() => window.__spike && window.__spike.trainDock().list.progress >= 0.4, null, { timeout: 120000, polling: 20 })
    await shot(page, 'train-ring-half')
    await page.waitForFunction(() => window.__spike && window.__spike.trainDock().phase !== 'locked', null, { timeout: 120000, polling: 50 })
    await release(page, touch)
    console.log(name, 'train after hold', JSON.stringify(await tdock(page)))
    await page.waitForTimeout(800)
    await shot(page, 'train-undocking')
    await ctx.close()
  }
  console.log(name, 'done')
}
console.log(errors.length ? `ERRORS: ${errors.slice(0, 8).join('; ')}` : 'no page errors')
await browser.close(); await server.close()

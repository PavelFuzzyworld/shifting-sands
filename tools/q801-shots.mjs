// Q801 / Q802 screenshots (Pavel 2026-11-29: more photo requests, ten trophies, more herds): the Mayor's rows for the houseboat village, the rock village and the treehouse; a trophy on a liner, on a rock village's terrace,
// on an island, in a forest, at a lighthouse and at a houseboat village (the spyglass aimed at it, the shot taken, the notice); the Mayor's trophy row; the herds. screenshots/q801/<date>-<name>.png.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q801-shots.mjs [scene ...]   (no scene: all of them)
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'
import { mkdirSync } from 'node:fs'

mkdirSync('screenshots/q801', { recursive: true })
const server = await createServer({ server: { port: 5231 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const MAYOR = ['photo-marina', 'photo-rock', 'photo-treehouse', 'trophy-pay']
const SPY = ['trophy-liner', 'trophy-liner-small', 'trophy-rock', 'trophy-island', 'trophy-forest', 'trophy-lighthouse', 'trophy-marina']
const SITE = { 'trophy-liner': 'liner', 'trophy-liner-small': 'liner', 'trophy-rock': 'outcrop', 'trophy-island': 'island', 'trophy-forest': 'forest', 'trophy-lighthouse': 'lighthouse', 'trophy-marina': 'marina' } // (the site of the trophy each scene is about: the nearest listed trophy may be another one)
const want = process.argv.slice(2), pick = (l) => (want.length ? l.filter((n) => want.includes(n)) : l)
const open = async (scene, w = 1280, h = 720) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(`${scene}: ${e.message}`))
  await page.goto(`${base}?scene=${scene}&notitle&nointro`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  await page.waitForTimeout(4000)
  return { ctx, page }
}
for (const scene of pick(MAYOR)) {
  const { ctx, page } = await open(scene)
  out[scene] = await page.evaluate(() => { const s = window.__spike; return { photo: s.photoRequests().ladders.find((l) => l.length)?.[0]?.kind, trophies: s.trophies().info } })
  await page.screenshot({ path: shotPath(`screenshots/q801/${scene}.png`) })
  await ctx.close()
}
for (const scene of pick(SPY)) {
  const { ctx, page } = await open(scene)
  const info = await page.evaluate(() => {
    const s = window.__spike, t = s.trophies()
    return { places: t.places, list: t.list.map((x) => ({ id: x.id, site: x.site })), cands: s.glassCands().filter((c) => c.key.startsWith('trophy:')) }
  })
  out[scene] = { cands: info.cands.map((c) => `${c.key}@${c.d}`) }
  // aim the glass at the scene's trophy (the nearest listed), shoot, read the book
  const ofSite = (c) => info.list.find((x) => `trophy:${x.id}` === c.key)?.site === SITE[scene]
  const target = [...info.cands].filter(ofSite).sort((a, b) => a.d - b.d)[0]
  if (!target) { out[scene].error = 'no trophy candidate in range'; await page.screenshot({ path: shotPath(`screenshots/q801/${scene}-none.png`) }); await ctx.close(); continue }
  await page.screenshot({ path: shotPath(`screenshots/q801/${scene}-sail.png`) })
  const place = info.places.find((p) => `trophy:${p.id}` === target.key)
  await page.evaluate(() => window.__spike.openGlassNow())
  await page.waitForTimeout(2500)
  await page.evaluate((p) => { window.__spike.aimGlassAt(p.x, p.y + 0.8, p.z); window.__spike.glassZoomTo(6) }, place)
  await page.waitForTimeout(800)
  const g = await page.evaluate(() => window.__spike.glass())
  out[scene].focus = g.focus; out[scene].lines = g.lines; out[scene].hidden = g.hidden
  await page.screenshot({ path: shotPath(`screenshots/q801/${scene}-glass.png`) })
  if (g.focus === target.key) {
    await page.keyboard.press('f')
    await page.waitForTimeout(700)
    out[scene].book = await page.evaluate(() => window.__spike.trophies().book)
    await page.screenshot({ path: shotPath(`screenshots/q801/${scene}-shot.png`) })
  }
  await ctx.close()
}
if (pick(['herds-more']).length) {
  const { ctx, page } = await open('herds-more')
  await page.waitForTimeout(6000) // (the animal models load in the background)
  out.herds = await page.evaluate(() => { const a = window.__spike.animals?.(); return a ? { herds: a.herds.length, cows: a.herds.filter((h) => h.species === 'cow').length, deer: a.herds.filter((h) => h.species === 'deer').length } : null })
  await page.screenshot({ path: shotPath('screenshots/q801/herds-more.png') })
  await ctx.close()
}
console.log(JSON.stringify(out, null, 1))
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

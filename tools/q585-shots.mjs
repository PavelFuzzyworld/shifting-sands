// Q585 / Q586 screenshots: an action shown with the world FROZEN (Q586): the still pause, our volley in slow motion followed by the camera (a series from the shot to the impact), the result in the letterbox, the panel back with the row greyed; a Brace;
// the damage looks (scorch marks, rips, a lowered sail) on a nearly beaten pirate. Fails loudly if a ship or the clock moved during a show. Writes screenshots/q586/*.png (dated). Run: CHROME_PATH=<chrome-headless-shell> node tools/q585-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const DIR = process.env.SHOTS_DIR ?? 'screenshots/q586' // (Q598 runs it with SHOTS_DIR=screenshots/q598)
mkdirSync(DIR, { recursive: true })
const server = await createServer({ server: { port: 5585 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = [], problems = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })

const still = () => page.evaluate(() => { const f = window.__spike.fight(); return f ? { poses: f.poses, day: f.day, t: f.t } : undefined })
const same = (a, b, what) => {
  const d = Math.max(Math.abs(a.day - b.day), Math.abs(a.t - b.t), ...Object.keys(a.poses).flatMap((k) => ['x', 'z', 'heading'].map((q) => Math.abs((a.poses[k]?.[q] ?? 0) - (b.poses[k]?.[q] ?? 0)))))
  console.log(`${what}: largest change ${d}`)
  if (d > 1e-6) problems.push(`${what}: the world MOVED during the show (${d})`)
}
/** Holds Enter until the show starts (the strip's hold), then lets go. */
const holdUntilShow = async () => { await page.keyboard.down('Enter'); await page.waitForFunction(() => !!window.__spike.fight()?.show, null, { timeout: 120000 }); await page.keyboard.up('Enter') }
const backToAim = () => page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 240000 })

let page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(`${base}?scene=battle&seed=1`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 60000 })
await page.waitForTimeout(3000)
// 1. Cannons: the pause, the slow-motion flight, the result, the panel back
let a = await still()
await holdUntilShow()
await page.screenshot({ path: shotPath(`${DIR}/cannons-0-pre-frozen.png`) })
for (let i = 1; i <= 8; i++) {
  const s = await page.evaluate(() => window.__spike.fight()?.show)
  console.log(i, JSON.stringify(s))
  if (!s || s.phase === 'result') break
  await page.screenshot({ path: shotPath(`${DIR}/cannons-${i}-${s.phase}.png`) })
}
await page.waitForFunction(() => window.__spike.fight()?.show?.phase === 'result', null, { timeout: 240000 }); await page.waitForTimeout(600)
await page.screenshot({ path: shotPath(`${DIR}/cannons-9-result.png`) })
await backToAim(); await page.waitForTimeout(600)
await page.screenshot({ path: shotPath(`${DIR}/cannons-10-back-greyed.png`) })
same(a, await still(), 'cannons show')
// 2. Brace (the strip's next usable row: Cannons is reloading, so the focus is on Brace)
a = await still()
await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400)
const entry = await page.evaluate(() => window.__spike.fight()?.ui?.entry)
console.log('focused entry', entry)
await holdUntilShow()
await page.screenshot({ path: shotPath(`${DIR}/brace-0-pre.png`) })
await page.waitForFunction(() => { const s = window.__spike.fight()?.show; return s?.phase === 'act' && s.t >= 0.6 }, null, { timeout: 120000 }) // (0.6 s of SHOW time: headless runs a few frames a second)
await page.screenshot({ path: shotPath(`${DIR}/brace-1-act.png`) })
await backToAim()
same(a, await still(), `${entry} show`)
await page.close()

// 3. The damage looks: a pirate nearly beaten (hull 3 of 10); its sails and our hull damaged by hand to see every look
page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(`${base}?scene=battle-near-win&seed=1`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 60000 })
await page.waitForTimeout(3000)
await page.screenshot({ path: shotPath(`${DIR}/damage-0-before.png`) })
await page.evaluate(() => { const f = window.__spike.fight(), p = f.ships.find((s) => s.id !== 'you:0'); p.stats.sailHp[0] = 1; if (p.stats.sailHp.length > 1) p.stats.sailHp[1] = 0; window.__spike.fightTweak('you:0', { hull: 4 }) })
await page.waitForTimeout(2500)
await page.screenshot({ path: shotPath(`${DIR}/damage-1-scorch-torn-lowered.png`) })
a = await still()
await holdUntilShow()
await page.waitForFunction(() => window.__spike.fight()?.show?.phase === 'result', null, { timeout: 240000 }); await page.waitForTimeout(600)
await page.screenshot({ path: shotPath(`${DIR}/damage-2-after-volley.png`) })
same(a, await still(), 'damage show')
await page.close()

console.log(errors.length ? errors.join('\n') : 'no errors')
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'nothing moved')
await browser.close(); await server.close()
if (problems.length || errors.length) process.exit(1)

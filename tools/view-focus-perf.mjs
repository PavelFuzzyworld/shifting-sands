// Q818 S5 (the check): frame times and stream counts with the far view anchor (ON) and with ?viewfocus=off (OFF), for the three cases that matter. Compare ON vs OFF relative to each other (headless is slow), look for spikes.
//  A) return from a far sight: the ship 700 m from the pirate base, __spike.sightBase(), to the end of the scene, then 3 s more.
//  B) a glass pan: the spyglass at zoom 4 swept 180 degrees over ~6 s toward ground ~600 m away (the far anchor's regrabs, the villages that wake).
//  C) the ending's flight (startBaseEnding('tour')), the first 30 s.
// Each case runs twice per mode: a TIMING run (only a requestAnimationFrame delta log in the page, nothing else touching the game) and a COUNTS run (viewFocus() + homecoming() sampled every frame, which itself costs time).
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/view-focus-perf.mjs [A] [B] [C]     (default all; SHOT_GL=swiftshader forces software GL; default metal on macOS like tools/screenshots.mjs; SECS_C=30)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

mkdirSync('screenshots/q818', { recursive: true })
const server = await createServer({ server: { port: 5819 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const gl = process.env.SHOT_GL ?? (process.platform === 'darwin' ? 'metal' : 'swiftshader')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', `--use-angle=${gl}`, ...(gl === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : []), '--ignore-gpu-blocklist'] })
const errors = []
const ALL_ENTRIES = (await server.ssrLoadModule('/src/sim/almanac.ts')).ALMANAC_ORDER
const cases = process.argv.slice(2).filter((a) => /^[ABC]$/.test(a)); if (!cases.length) cases.push('A', 'B', 'C')
const SECS_C = Number(process.env.SECS_C ?? 30)

const open = async (query) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript((entries) => {
    navigator.getGamepads = () => []
    try { localStorage.clear(); localStorage.setItem('shifting-sands:dev:piratePeace', '1'); localStorage.setItem('shifting-sands:almanac:v1:seed1', JSON.stringify({ v: 1, u: entries, n: [] })) } catch {}
    window.__ft = []; window.__tag = 'start'; window.__log = false
    let last = 0
    const tick = (t) => { if (window.__log && last) window.__ft.push([window.__tag, t - last, window.__sample ? window.__sample() : null]); last = t; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  }, [...ALL_ENTRIES])
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  return page
}
const counts = (page) => page.evaluate(() => window.__spike.viewFocus())
const settle = async (page, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const c = await counts(page); if (c.pending === 0) return c; await page.waitForTimeout(250) } return counts(page) }
const skipFirst = async (page) => { for (let i = 0; i < 40; i++) { await page.waitForTimeout(500); if (!(await page.evaluate(() => window.__spike.sight() || window.__spike.camNow().tour))) break; await page.keyboard.press('Backspace') } }
const installSampler = (page) => page.evaluate(() => { // (COUNTS run: every frame the stream counts and how many villages have people)
  window.__sample = () => { const v = window.__spike.viewFocus(); return { far: v.far, chunks: v.chunks, tiles: v.tiles, villages: v.villages, pending: v.pending, woken: window.__spike.homecoming().villages.filter((q) => q.agents > 0).length } }
})
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN }
const stats = (ms) => ({ frames: ms.length, worst: +Math.max(...ms).toFixed(0), p95: +pct(ms, 0.95).toFixed(0), median: +pct(ms, 0.5).toFixed(0) })

const bearingTo = (spot, dist) => { let dx = -spot.x, dz = -spot.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; return { x: spot.x + dx * dist, z: spot.z + dz * dist, h: Math.atan2(-dx, -dz) } }

const run = async (kase, off, sample) => {
  const page = await open(`?seed=1&notitle&nointro${off ? '&viewfocus=off' : ''}`)
  await page.waitForTimeout(4000)
  await page.evaluate(() => window.__spike.setTime(300))
  let ship
  if (kase === 'A') {
    const spot = (await page.evaluate(() => window.__spike.base())).spot, to = bearingTo(spot, 700)
    await page.evaluate((t) => window.__spike.teleport(t.x, t.z, t.h, false), to)
    await skipFirst(page)
    ship = await settle(page)
    if (sample) await installSampler(page)
    await page.evaluate(() => { window.__tag = 'sail'; window.__log = true })
    await page.waitForTimeout(1500)
    await page.evaluate(() => { window.__tag = 'sight'; window.__spike.sightBase() })
    let phaseAt = {}
    for (let i = 0; i < 400; i++) {
      await page.waitForTimeout(250)
      const s = await page.evaluate(() => window.__spike.sight())
      if (!s) break
      if (s.phase && !(s.phase in phaseAt)) phaseAt[s.phase] = i * 0.25
    }
    await page.evaluate(() => { window.__tag = 'after' })
    await page.waitForTimeout(3000)
    var extra = { ship, phaseAt }
  } else if (kase === 'B') {
    await page.evaluate(() => window.__spike.teleport(-300, 300, 0, false))
    await skipFirst(page)
    ship = await settle(page)
    const pos = await page.evaluate(() => window.__spike.camNow().pivot)
    if (sample) await installSampler(page)
    await page.evaluate(() => { window.__tag = 'open'; window.__log = true; window.__spike.openGlassNow() })
    await page.waitForTimeout(2500)
    await page.evaluate(() => { window.__tag = 'pan'; window.__spike.glassZoomTo(4) })
    const N = 60, R = 600
    for (let i = 0; i <= N; i++) { // 180 degrees in ~6 s
      const a = (i / N) * Math.PI
      await page.evaluate((t) => window.__spike.aimGlassAt(t.x, 12, t.z), { x: pos[0] + Math.cos(a) * R, z: pos[2] + Math.sin(a) * R })
      await page.waitForTimeout(100)
    }
    await page.evaluate(() => { window.__tag = 'after' })
    await page.waitForTimeout(3000)
    var extra = { ship }
  } else {
    await page.evaluate(() => window.__spike.teleport(-900, 900, 0, false))
    await skipFirst(page)
    ship = await settle(page)
    if (sample) await installSampler(page)
    await page.evaluate(() => { window.__tag = 'flight'; window.__log = true; window.__spike.startBaseEnding('tour') })
    await page.waitForTimeout(SECS_C * 1000)
    var extra = { ship }
  }
  const log = await page.evaluate(() => { window.__log = false; return window.__ft })
  await page.context().close()
  return { log, ...extra }
}
const fmt = (c) => c ? `ch ${c.chunks} t ${c.tiles} v ${c.villages} woken ${c.woken} far ${c.far ? c.far.join(',') : '-'}` : ''
for (const kase of cases) {
  for (const off of [false, true]) {
    const mode = off ? 'OFF' : 'ON '
    const t = await run(kase, off, false)
    const byTag = {}; for (const [tag, ms] of t.log) (byTag[tag] ??= []).push(ms)
    console.log(`${kase} ${mode} timing  all ${JSON.stringify(stats(t.log.map((r) => r[1])))}`)
    for (const [tag, ms] of Object.entries(byTag)) console.log(`   ${tag.padEnd(6)} ${JSON.stringify(stats(ms))}`)
    const sorted = [...t.log].sort((a, b) => b[1] - a[1]).slice(0, 3).map((r) => `${r[0]}:${r[1].toFixed(0)}`)
    console.log(`   top3 ${sorted.join(' ')}  ship-only ${fmt(t.ship)} ${t.phaseAt ? JSON.stringify(t.phaseAt) : ''}`)
    const c = await run(kase, off, true)
    const rows = c.log.filter((r) => r[2])
    let regrabs = 0, maxWake = 0, prevFar = null, prevWoken = rows[0]?.[2].woken ?? 0, peak = { chunks: 0, tiles: 0, villages: 0 }
    const tl = []; let tAcc = 0
    rows.forEach(([tag, ms, s], i) => {
      tAcc += ms
      if (s.far && (!prevFar || Math.hypot(s.far[0] - prevFar[0], s.far[1] - prevFar[1]) > 1)) regrabs++
      prevFar = s.far
      maxWake = Math.max(maxWake, s.woken - prevWoken); prevWoken = s.woken
      for (const k of Object.keys(peak)) peak[k] = Math.max(peak[k], s[k])
      if (i % Math.max(1, Math.floor(rows.length / 14)) === 0) tl.push(`${(tAcc / 1000).toFixed(1)}s ${tag} ${fmt(s)} pend ${s.pending}`)
    })
    console.log(`${kase} ${mode} counts  regrabs ${regrabs}  max wakes/frame ${maxWake}  peak ${JSON.stringify(peak)}  frames ${rows.length}`)
    for (const l of tl) console.log(`   ${l}`)
    console.log(`   (sampled run frame times: ${JSON.stringify(stats(rows.map((r) => r[1])))})`)
  }
}
console.log(`GL: ${gl}`)
console.log(errors.length ? `ERRORS\n${errors.slice(0, 10).join('\n')}` : 'no page errors')
await browser.close(); await server.close(); process.exit(0)

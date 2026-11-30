// Q772 S0 screenshots (Pavel 2026-11-30: "let's keep just a light storm in place, even after the lighthouses are up"): the south-west storm from outside, FULL ('pirate-line') against LIGHT
// ('storm-light'), and from inside the light storm; desktop 1280x720 and one phone size 844x390. Also prints the light storm's side effects (strength, the sailboat's zone wind, the hide / outline limits).
// Writes screenshots/q772/<date>-*.png (shotPath). Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q772-shots.mjs     (ONLY=storm: this part; later slices add look | fight | crumble | ending)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q772', { recursive: true })
const server = await createServer({ server: { port: 5772 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport, touch) => {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q772/${name}.png`) })
const SIZES = [['desktop', { width: 1280, height: 720 }, false], ['touch-844x390', { width: 844, height: 390 }, true]]
const out = {}

if (!process.env.ONLY || process.env.ONLY === 'storm') {
  for (const [label, vp, touch] of SIZES) {
    for (const [scene, tag] of [['pirate-line', 'full'], ['storm-light', 'light']]) {
      const page = await open(`?scene=${scene}&notitle&nointro${touch ? '&touch' : ''}`, vp, touch)
      await page.waitForTimeout(6000)
      out[`${label}:${tag}:outside`] = await page.evaluate(() => { const s = window.__spike.storms(); return { region: s.region, puffs: s.puffs, here: s.here } })
      await shot(page, `${label}-storm-${tag}-outside`)
      if (tag === 'light') {
        // inside the line: the point along the ship's own way (either sign of the heading) where the storm first reads about the light level, then 40 m on (the start is outside, facing the line)
        const to = await page.evaluate(() => {
          const sim = window.__spike.sim(), st = window.__spike.storms()
          for (const dir of [1, -1]) for (let d = 100; d < 600; d += 10) { const x = sim.x + dir * Math.sin(sim.heading) * d, z = sim.z + dir * Math.cos(sim.heading) * d; if (st.strengthAt(x, z) > 0.3) return { x: sim.x + dir * Math.sin(sim.heading) * (d + 40), z: sim.z + dir * Math.cos(sim.heading) * (d + 40), h: sim.heading + (dir < 0 ? Math.PI : 0) } }
          return { x: sim.x, z: sim.z, h: sim.heading }
        })
        await page.evaluate((t) => window.__spike.teleport(t.x, t.z, t.h, false), to)
        await page.waitForTimeout(3500)
        out[`${label}:light:inside`] = await page.evaluate(() => { const s = window.__spike.storms(); return { region: s.region, here: s.here, at: window.__spike.sim() && [Math.round(window.__spike.sim().x), Math.round(window.__spike.sim().z)] } })
        await shot(page, `${label}-storm-light-inside`)
      }
      await page.context().close()
    }
  }
}
console.log(JSON.stringify(out, null, 1))
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

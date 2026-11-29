// Q760 screenshots: nothing inside a storm is drawn while the wall is seen from outside (trees / palms showed through the soft wall).
// Scene storm-wall-trees (green lands, a grown storm 200 m ahead), storm-inside (everything stays drawn) and pirate-line (the perpetual region storm's wall).
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q760-shots.mjs before|after [wall|inside|region]   -> screenshots/q760/<date>-<before|after>-*.png
// 'before' turns the hiding off (__spike.stormHide(false)) in every scene: the pictures as before Q760. 'after' asserts __spike.stormHidden() > 0 in storm-wall-trees and the region scene and == 0 in storm-inside,
// and prints the refresh time (__spike.stormHideStats). (A felled palm / stump staying hidden after a storm passes is checked in test/stormHide.test.ts.)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const phase = process.argv[2] === 'after' ? 'after' : 'before'
const only = process.argv[3]
mkdirSync('screenshots/q760', { recursive: true })
const server = await createServer({ server: { port: 5760 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = [], fails = []
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) fails.push(what) }
const open = async (query, viewport) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  if (phase === 'before') await page.evaluate(() => window.__spike.stormHide?.(false))
  await page.waitForTimeout(4500)
  return page
}
const shot = (page, name) => page.screenshot({ path: shotPath(`screenshots/q760/${phase}-${name}.png`) })
const VP = { width: 1280, height: 720 }
const hidden = (page) => page.evaluate(() => (window.__spike.stormHidden ? window.__spike.stormHidden() : -1))
const info = (page) => page.evaluate(() => { const s = window.__spike; return JSON.stringify({ storm: (({ here, list }) => ({ here, st: list.map((t) => [Math.round(t.x), Math.round(t.z), Math.round(t.age)]) }))(s.storms()), hidden: s.stormHidden ? s.stormHidden() : null }) })

if (!only || only === 'wall') {
  const page = await open('scene=storm-wall-trees&nointro', VP)
  await page.waitForTimeout(2500)
  console.log('wall', await info(page))
  await shot(page, 'storm-wall-trees')
  await page.evaluate(() => window.__spike.view(0, 0.07, 45)); await page.waitForTimeout(1200)
  await shot(page, 'storm-wall-trees-level')
  await page.evaluate(() => window.__spike.view(0.5, 0.35, 60)); await page.waitForTimeout(1200)
  await shot(page, 'storm-wall-trees-side')
  // back off from the storm (its edge about 300 m, then 380 m away: the wall is thinner there, the forest at its foot is what showed through), looking at it
  for (const back of [100, 180]) {
    await page.evaluate((back) => { const s = window.__spike, q = s.sim(), t = s.storms().list[0], d = Math.hypot(t.x - q.x, t.z - q.z), ux = (t.x - q.x) / d, uz = (t.z - q.z) / d; s.teleport(q.x - ux * back, q.z - uz * back, Math.atan2(-ux, -uz), false); s.view(0, 0.12, 40) }, back)
    await page.waitForTimeout(3000)
    console.log('back', back, await info(page))
    await shot(page, `storm-wall-trees-back${back}`)
  }
  if (phase === 'after') { check((await hidden(page)) > 0, 'storm-wall-trees: stormHidden > 0'); console.log('wall refresh ms', await page.evaluate(() => JSON.stringify(window.__spike.stormHideStats()))) }
  await page.context().close()
}
if (!only || only === 'inside') {
  const page = await open('scene=storm-inside&nointro', VP)
  await page.waitForTimeout(3500)
  console.log('inside', await info(page))
  await shot(page, 'storm-inside')
  if (phase === 'after') check((await hidden(page)) === 0, 'storm-inside: stormHidden == 0')
  await page.context().close()
}
if (!only || only === 'region') {
  const page = await open('scene=pirate-line&nointro', VP)
  await page.waitForTimeout(6000)
  await page.evaluate(() => { const s = window.__spike; s.teleport(-40, 418, Math.PI / 2, false); s.view(0, 0.25, 34); s.setDust(0.3) })
  await page.waitForTimeout(5000)
  console.log('region', await info(page))
  await shot(page, 'region-wall')
  if (phase === 'after') check((await hidden(page)) > 0, 'region: stormHidden > 0 (camera outside, the wall in view)')
  console.log('region refresh ms', await page.evaluate(() => JSON.stringify(window.__spike.stormHideStats())))
  await page.context().close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
if (fails.length) console.log('FAILED:', fails.join('; '))
await browser.close(); await server.close()
if (fails.length) process.exit(1)

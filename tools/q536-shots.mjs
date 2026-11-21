// Q536 screenshots: the first-sighting scenes (Pavel 2026-11-21): the village tour's new two-line title ("You've just discovered" over the name), the first pirate ship ("You've just seen" / "a pirate ship") and a train
// ("You've just discovered sand train" / its name), desktop and touch size; plus the natural path: a free-roam ship placed in sight of a train starts the scene by itself, once (it is saved with the story flags).
// Writes screenshots/q536/*.png (dated by shotPath). Run: CHROME_PATH=<chrome-headless-shell> node tools/q536-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q536', { recursive: true })
const server = await createServer({ server: { port: 5536 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const open = async (query, viewport = { width: 1280, height: 720 }) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.setItem('shifting-sands:dev:piratePeace', '1') } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  return page
}
const mid = async (page, name) => { // a picture in the middle of the scene, when the title is full
  await page.waitForFunction(() => { const s = window.__spike.sight?.() ?? window.__spike.tour(); return !s || s.t >= s.length * 0.5 }, null, { timeout: 60000 })
  await page.screenshot({ path: shotPath(`screenshots/q536/${name}.png`) })
}
for (const [label, vp, q] of [['desktop', { width: 1280, height: 720 }, ''], ['touch', { width: 800, height: 330 }, '&touch']]) {
  if (process.env.SIZE && process.env.SIZE !== label) continue // (SIZE=desktop|touch: only one of the two)
  let page = await open(`?nointro&seed=1&vessel=ship&notitle${q}`, vp) // the natural path (the real game): the ship is put 130 m from a pirate and the first-sighting scene starts by itself
  await page.waitForTimeout(4000)
  const pr = await page.evaluate(() => window.__spike.pirates().ships.find((p) => p.state !== 'beaten' && p.id < 1000))
  console.log('pirate', JSON.stringify(pr))
  await page.evaluate((p) => window.__spike.teleport(p.x + 130, p.z, Math.PI / 2, false), pr)
  await page.waitForFunction(() => !!window.__spike.sight?.(), null, { timeout: 240000 }).catch(() => console.log('no pirate scene started'))
  console.log('story', JSON.stringify(await page.evaluate(() => window.__spike.story())))
  await mid(page, `pirate-${label}`)
  await page.close()
  page = await open(`?scene=train-runner${q}`, vp)
  await page.waitForTimeout(6000)
  console.log('train', await page.evaluate(() => window.__spike.sightScene('train', 0)))
  await mid(page, `train-${label}`)
  await page.close()
  page = await open(`?nointro&seed=1${q}`, vp)
  await page.waitForTimeout(3000)
  await page.evaluate(() => window.__spike.arrivalTour(1))
  await mid(page, `village-${label}`)
  await page.close()
}
// the natural path: free roam, the ship put 150 m from the first train
{
  const page = await open('?nointro&seed=1')
  await page.waitForTimeout(4000)
  const t = await page.evaluate(() => window.__spike.trains().trains[0])
  console.log('train 0', JSON.stringify(t))
  await page.evaluate((t) => window.__spike.teleport(t.x + 120, t.z, 0, false), t)
  await page.waitForFunction(() => !!window.__spike.sight?.() || window.__spike.story().trains?.length, null, { timeout: 60000 }).catch(() => console.log('no scene started'))
  console.log('story', JSON.stringify(await page.evaluate(() => window.__spike.story())), JSON.stringify(await page.evaluate(() => window.__spike.sight())))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath('screenshots/q536/train-natural.png') })
  await page.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

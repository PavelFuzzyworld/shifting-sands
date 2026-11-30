// Q769 screenshots. Groups (argument, default all): `mayor` (slice 2: the builder-mayor scene: the Mayor screen with 'Ask Otto about the lighthouse', its held ring, his talk, the Quests tab before and after he comes aboard) and
// `repair` (slice 3: the work spot's prompts on desktop 1280x720 and touch 800x330, the unload, the cinematic's frames at t about 1, 3.5, 6 and the end, the rebuilt tower by noon and by midnight, the Quests tab with the pile).
// Writes screenshots/q769/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q769-shots.mjs [mayor|repair]
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const groups = process.argv.slice(2).length ? process.argv.slice(2) : ['mayor', 'repair']
mkdirSync('screenshots/q769', { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []

async function open(scene, viewport, touch, wait = 6000) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); sessionStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?scene=${scene}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(wait)
  return { ctx, page }
}
const shotOf = (page) => (name) => page.screenshot({ path: shotPath(`screenshots/q769/${name}.png`) })
const state = (page) => page.evaluate(() => window.__spike.repair())

if (groups.includes('mayor')) {
  const { ctx, page } = await open('builder-mayor', { width: 1280, height: 720 }, false)
  const shot = shotOf(page)
  await shot('mayor-row') // the Mayor screen: the first enabled row is selected
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400) // (the race rows come first at Goldbar: the builder's row is the third)
  await shot('mayor-row-focus')
  await page.keyboard.down('Enter'); await page.waitForTimeout(1500)
  await shot('mayor-row-hold') // the ring filling
  await page.waitForTimeout(1500); await page.keyboard.up('Enter'); await page.waitForTimeout(1500)
  await shot('talk')
  await page.keyboard.press('Escape').catch(() => {})
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(700) }
  await page.waitForTimeout(800)
  await shot('after-talk')
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(1200)
  await shot('quests') // (aboard: the lumber row; before asking it reads 'Find a builder for the lighthouse')
  await ctx.close()
}

if (groups.includes('repair')) {
  // desktop: the prompts, the unload, the cinematic
  { const { ctx, page } = await open('lighthouse-repair', { width: 1280, height: 720 }, false)
    const shot = shotOf(page)
    console.log('repair state', JSON.stringify(await state(page)))
    await shot('repair-prompt-desktop') // 'Hold to rebuild the lighthouse'
    await page.keyboard.down('KeyE'); await page.waitForTimeout(500)
    await shot('repair-hold-desktop') // the ring filling
    for (const [name, t] of [['cine-1', 1], ['cine-2', 3.5], ['cine-3', 6]]) {
      await page.waitForFunction((t) => { const s = window.__spike.repair().scene; return !!s && s.t >= t }, t, { timeout: 120000, polling: 50 })
      await shot(name)
    }
    await page.keyboard.up('KeyE')
    await page.waitForFunction(() => !window.__spike.repair().scene, null, { timeout: 120000, polling: 100 })
    await page.waitForTimeout(2500)
    console.log('after', JSON.stringify(await state(page)))
    await shot('cine-end') // the tower stands, the ship where it was
    await ctx.close() }
  { const { ctx, page } = await open('lighthouse-unload', { width: 1280, height: 720 }, false)
    const shot = shotOf(page)
    await shot('unload-prompt-desktop') // 'Hold to unload lumber'
    await page.keyboard.down('KeyE') // (headless runs about 8 ticks a second: the 1 s hold takes seconds of real time, so wait for the pile)
    await page.waitForFunction(() => window.__spike.repair().pile > 2, null, { timeout: 120000, polling: 100 }); await page.keyboard.up('KeyE'); await page.waitForTimeout(800)
    console.log('unload', JSON.stringify(await state(page)))
    await shot('unload-after-desktop') // 'Otto needs 6 lumber (5 there)'
    await page.keyboard.press('KeyQ'); await page.waitForTimeout(1200)
    await shot('quests-pile') // 'Bring lumber to the fallen lighthouse', '5 of 6 there, 0 aboard'
    await ctx.close() }
  // touch 800x330: the BUILD button
  for (const scene of ['lighthouse-repair', 'lighthouse-unload']) {
    const { ctx, page } = await open(scene, { width: 800, height: 330 }, true)
    await shotOf(page)(`${scene.replace('lighthouse-', '')}-prompt-touch`)
    await ctx.close()
  }
  // the rebuilt tower
  for (const [scene, name] of [['lighthouse-rebuilt', 'rebuilt-noon'], ['lighthouse-rebuilt-dark', 'rebuilt-midnight']]) {
    const { ctx, page } = await open(scene, { width: 1280, height: 720 }, false)
    await shotOf(page)(name)
    await ctx.close()
  }
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

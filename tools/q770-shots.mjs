// Q770 screenshots (the retired lighthouse keeper who lights the Night Watch). Groups (argument, default all): `mayor` (the operator-mayor scene: the Mayor screen with 'Ask Walter about the Night Watch', its held ring, his talk, the Quests tab)
// and `lamp` (the nightwatch-light / nightwatch-day scenes: the prompts on desktop 1280x720 and touch 800x330, the lighting scene's frames, the lit tower at night after, the day prompt).
// Writes screenshots/q770/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q770-shots.mjs [mayor|lamp]
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const groups = process.argv.slice(2).length ? process.argv.slice(2) : ['mayor', 'lamp']
mkdirSync('screenshots/q770', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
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
const shotOf = (page) => (name) => page.screenshot({ path: shotPath(`screenshots/q770/${name}.png`) })
const state = (page) => page.evaluate(() => window.__spike.repair())

if (groups.includes('mayor')) {
  const { ctx, page } = await open('operator-mayor', { width: 1280, height: 720 }, false)
  const shot = shotOf(page)
  await shot('mayor-row') // the Mayor screen
  const n = Number(process.env.DOWNS ?? 1)
  for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(400)
  await shot('mayor-row-focus') // the keeper's row selected
  await page.keyboard.down('Enter'); await page.waitForTimeout(1500)
  await shot('mayor-row-hold') // the ring filling
  await page.waitForTimeout(1500); await page.keyboard.up('Enter'); await page.waitForTimeout(1500)
  await shot('talk')
  console.log('after hold', JSON.stringify(await state(page)))
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(700) }
  await page.waitForTimeout(800)
  await shot('after-talk')
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(1200)
  await shot('quests') // aboard: 'Take Walter to the Night Watch'
  await ctx.close()
}

if (groups.includes('lamp')) {
  { const { ctx, page } = await open('nightwatch-light', { width: 1280, height: 720 }, false)
    const shot = shotOf(page)
    console.log('lamp state', JSON.stringify(await state(page)))
    await shot('light-prompt-desktop') // 'Hold to light the lamp'
    await page.keyboard.down('KeyE'); await page.waitForTimeout(500)
    await shot('light-hold-desktop') // the ring filling
    for (const [name, t] of [['scene-1', 0.6], ['scene-2', 2.4], ['scene-3', 3.6]]) {
      await page.waitForFunction((t) => { const s = window.__spike.repair().lamp; return !!s && s.t >= t }, t, { timeout: 120000, polling: 50 })
      await shot(name)
    }
    await page.keyboard.up('KeyE')
    await page.waitForFunction(() => !window.__spike.repair().lamp, null, { timeout: 120000, polling: 100 })
    await page.waitForTimeout(2500)
    console.log('after', JSON.stringify(await state(page)))
    await shot('scene-end') // the tower shines, the ship where it was
    await ctx.close() }
  { const { ctx, page } = await open('nightwatch-day', { width: 1280, height: 720 }, false)
    await shotOf(page)('day-prompt-desktop') // 'Come back at night'
    await ctx.close() }
  for (const [scene, name] of [['nightwatch-light', 'light-prompt-touch'], ['nightwatch-day', 'day-prompt-touch']]) {
    const { ctx, page } = await open(scene, { width: 800, height: 330 }, true)
    await shotOf(page)(name)
    await ctx.close()
  }
  { const { ctx, page } = await open('nightwatch-lit', { width: 1280, height: 720 }, false)
    await shotOf(page)('lit-midnight') // the lit Night Watch at night
    await ctx.close() }
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

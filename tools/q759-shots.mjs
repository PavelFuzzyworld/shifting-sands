// Q759 screenshots: the pause menu's Game tab with the Reset settings row, selected and waiting for the second press, desktop 1280x720 and touch 568x320;
// then the second press: the saved settings are the defaults (Sound changed beforehand) and the saved game is still there.
// Writes screenshots/q759/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q759-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q759', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [label, viewport, query] of [['desktop-1280x720', { width: 1280, height: 720 }, ''], ['touch-568x320', { width: 568, height: 320 }, '&touch&insets=0,47,21,47']]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q759')) { sessionStorage.setItem('q759', '1'); localStorage.clear(); localStorage.setItem('shift.settings.v1', JSON.stringify({ rumbleStrength: 30, invertY: false, soundVolume: 90, minimap: 'off', aoV2: true })); localStorage.setItem('shift.perf.v1', JSON.stringify({ level: 2, failed: { 3: 40 }, history: [] })); localStorage.setItem('shift.keepme.v1', 'saved game') } } catch { /* fresh */ } })
  await page.goto(`${base}?x=1&seed=1&notitle&nointro${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  const lvl0 = await page.evaluate(() => window.__spike.perfLevel?.())
  if (lvl0 !== 2 && !query) console.log('q759 note: perf level before =', lvl0)
  await page.evaluate(() => { const s = window.__spike; s.setPaused(true); s.setMenu(s.menuState().rows.indexOf('resetSettings')) })
  await page.waitForTimeout(800)
  const state = () => page.evaluate(() => ({ settings: JSON.parse(localStorage.getItem('shift.settings.v1') ?? 'null'), perf: localStorage.getItem('shift.perf.v1'), kept: localStorage.getItem('shift.keepme.v1') }))
  console.log('q759', label, 'before', JSON.stringify(await state()))
  await page.screenshot({ path: shotPath(`screenshots/q759/${label}-row.png`) })
  await page.evaluate(() => window.__spike.setMenu(window.__spike.menuState().rows.indexOf('resetSettings'), true))
  await page.waitForTimeout(500)
  await page.screenshot({ path: shotPath(`screenshots/q759/${label}-confirm.png`) })
  await page.keyboard.press(label.startsWith('desktop') ? 'Enter' : 'Enter'); await page.waitForTimeout(600)
  const after = await state()
  console.log('q759', label, 'after', JSON.stringify(after))
  if (after.settings?.rumbleStrength !== 100 || after.settings?.soundVolume !== 30 || after.settings?.minimap !== 'mid' || after.settings?.invertY !== true) errors.push(`${label}: settings not the defaults`)
  const lvl1 = await page.evaluate(() => window.__spike.perfLevel?.()); console.log('q759', label, 'perf level', lvl0, '->', lvl1)
  if (lvl0 === 2 && lvl1 !== 0) errors.push(`${label}: monitor not restarted`)
  if (after.perf && JSON.parse(after.perf).level !== 0) errors.push(`${label}: perf not reset`)
  if (after.kept !== 'saved game') errors.push(`${label}: other storage touched`)
  await page.screenshot({ path: shotPath(`screenshots/q759/${label}-after.png`) })
  await page.close()
}
console.log('q759', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
await browser.close(); await server.close()

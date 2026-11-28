// Q747 slices 1 and 5 screenshots: the Crew tab, the Skills screen and each skill's page (a traveller working a Mate spot on the large ship, a skill focused), desktop 1280x720 and touch 568x320.
// Writes screenshots/q747/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q747-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q747', { recursive: true })
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [label, viewport, query] of [['desktop-1280x720', { width: 1280, height: 720 }, ''], ['touch-568x320', { width: 568, height: 320 }, '&touch&insets=0,47,21,47']]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
  await page.goto(`${base}?x=1&vessel=shipLarge${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.evaluate(() => { const s = window.__spike; s.setRescued?.(4); s.advance(1) })
  await page.keyboard.press('KeyK')
  await page.evaluate(() => window.__spike.openQuests?.())
  await page.waitForTimeout(500)
  await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('personnel')) })
  await page.waitForTimeout(400)
  const rows = () => page.evaluate(() => { const q = window.__spike.quests(); return { sel: q.sel, rows: q.rows.map((r) => `${r.label}${r.note ? ` [${r.note}]` : ''}${r.enabled ? '' : ' (grey)'}`) } })
  const snap = async (step) => { await page.waitForTimeout(400); await page.screenshot({ path: shotPath(`screenshots/q747/${label}-${step}.png`) }); console.log('q747', label, step, JSON.stringify(await rows())) }
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100)
  await page.keyboard.press('Enter'); await page.waitForTimeout(100)
  await page.keyboard.press('Enter') // the first traveller takes the Mate spot
  await snap('crew-tab')
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(100)
  await page.keyboard.press('Enter'); await snap('skills-pilot')
  for (const k of ['fighter', 'trader', 'engineer']) { await page.keyboard.press('ArrowDown'); await snap(`skills-${k}`) }
  // Slice 5: a skill's own page (press a skill): the page of each skill (and its second page when the text runs on)
  const status = () => page.evaluate(() => window.__spike.quests().status ?? '')
  const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(350) }
  for (let i = 0; i < 3; i++) await key('ArrowUp')
  for (const kk of ['pilot', 'fighter', 'trader', 'engineer']) {
    await key('Enter'); await snap(`page-${kk}`)
    const st = await status(); if (!st.startsWith(`${kk[0].toUpperCase()}${kk.slice(1)}: the crew has`)) { errors.push(`${label}: the ${kk} page shows "${st}"`); console.log('q747 WRONG PAGE', kk, st) }
    const more = await page.evaluate(() => window.__spike.quests().rows.some((r) => /^More/.test(r.label)))
    if (more) { await key('ArrowLeft'); await key('Enter'); await snap(`page-${kk}-more`) } // (More is the first button; Left / Right move between the buttons)
    await key('Escape') // (Circle / Esc: Back to the skills, on that skill's row)
    if (/: the crew has/.test(await status())) { errors.push(`${label}: Esc on the ${kk} page did not return to the skills`); console.log('q747 NO BACK', kk) }
    await key('ArrowDown')
  }
  await page.close()
}
console.log('q747', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
await browser.close(); await server.close()

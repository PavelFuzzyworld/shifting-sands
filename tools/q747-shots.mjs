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

// Slices 2-4: what a hire would add (the Inn), the fight's cannons description with the Fighter fragment, the Harbour master's repair row, the Store's sell row, the Ship tab's speed and room notes
// (a dock at the home village, skills set with the dev hook), and the phone skill page's Add a point button held half way.
for (const [label, viewport, query] of [['desktop-1280x720', { width: 1280, height: 720 }, ''], ['touch-568x320', { width: 568, height: 320 }, '&touch&insets=0,47,21,47']]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
  await page.goto(`${base}?x=1&vessel=ship${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.evaluate(() => { const s = window.__spike; s.advance(1); s.setSkills({ pilot: 2, fighter: 2, trader: 2, engineer: 4 }); s.earn('bounty', 300); s.setHull(5) })
  const sp = await page.evaluate(() => window.__spike.dockSpots().find((d) => d.vi === 0))
  await page.evaluate((d) => { window.__spike.teleport(d.x, d.z, d.heading); window.__spike.advance(1) }, sp)
  await page.evaluate(() => window.__spike.dockNow())
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => { window.__spike.advance(0.5); return window.__spike.dock().phase === 'docked' })) break }
  await page.waitForTimeout(2500)
  for (let i = 0; i < 8 && await page.evaluate(() => window.__spike.talk() !== null); i++) { await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) }
  const vrows = () => page.evaluate(() => { const v = window.__spike.visit(); return { screen: v.screen, rows: v.choices.map((r) => `${r.id}${r.enabled ? '' : ' (grey)'}`) } })
  const shot = async (step) => { await page.waitForTimeout(600); await page.screenshot({ path: shotPath(`screenshots/q747/${label}-${step}.png`) }); console.log('q747', label, step, JSON.stringify(await vrows())) }
  const go = async (row) => { await page.evaluate((r) => window.__spike.dockRow(r), row); await page.waitForTimeout(300) }
  await go('inn'); await go('hireCrew'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await shot('hire-delta') // (the third candidate raises the Pilot and the Fighter)
  await go('back'); await go('back')
  await go('harbour'); await shot('harbour-repair')
  await go('back')
  await page.evaluate(() => window.__spike.setCargo([{ from: 1, n: 5, paid: 50 }, { from: 0, n: 3, paid: 30 }]))
  await go('store'); await page.keyboard.press('ArrowDown'); await shot('store-sell')
  await page.keyboard.press('KeyK')
  await page.evaluate(() => window.__spike.openQuests?.())
  await page.waitForTimeout(500)
  await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('ship')) })
  await shot('ship-tab')
  const notes = await page.evaluate(() => window.__spike.quests().rows.map((r) => `${r.label} [${r.note ?? ''}]`))
  console.log('q747', label, 'ship rows', JSON.stringify(notes))
  if (label.startsWith('touch')) for (const n of notes) { const note = /\[(.*)\]$/.exec(n)?.[1] ?? ''; if (note.length > 26) errors.push(`${label}: a Ship tab note is over 26 characters: ${n}`) }
  if (!notes.some((n) => /Pilot \+\d+ %/.test(n)) || !notes.some((n) => /\+1 E/.test(n))) errors.push(`${label}: the Ship tab does not name the Pilot and the Engineer: ${JSON.stringify(notes)}`)
  await page.close()
}
for (const [label, viewport, query] of [['desktop-1280x720', { width: 1280, height: 720 }, ''], ['touch-568x320', { width: 568, height: 320 }, '&touch']]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
  await page.goto(`${base}?scene=battle-large&seed=1${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(3000)
  await page.evaluate(() => { const s = window.__spike; s.setSkills({ pilot: 2, fighter: 3, engineer: 3 }); s.closeAimNow(); s.advance(1) })
  await page.waitForTimeout(800)
  await page.evaluate(() => { window.__spike.aimAt(0) })
  await page.waitForFunction(() => window.__spike.fight()?.aim, null, { timeout: 60000 })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: shotPath(`screenshots/q747/${label}-fight-cannons.png`) })
  const desc = await page.evaluate(() => window.__spike.fight()?.desc ?? '')
  console.log('q747', label, 'fight', JSON.stringify(desc))
  if (!/Fighter 3 \(.*\): \+\d+ to hit/.test(desc)) errors.push(`${label}: the cannons description has no Fighter fragment: ${desc}`)
  await page.close()
}
{ // the phone skill page: Add a point held half way (the label keeps its size while the ring fills)
  const page = await browser.newPage({ viewport: { width: 568, height: 320 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch { /* fresh */ } })
  await page.goto(`${base}?x=1&vessel=ship&touch&insets=0,47,21,47`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.evaluate(() => window.__spike.advance(1))
  await page.keyboard.press('KeyK')
  await page.evaluate(() => window.__spike.openQuests?.())
  await page.waitForTimeout(500)
  await page.evaluate(() => { const s = window.__spike; s.setBookTab?.(s.quests().tabs.indexOf('personnel')) })
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter'); await page.waitForTimeout(300) // the Captain row opens the Skills screen
  await page.keyboard.press('Enter'); await page.waitForTimeout(400) // the first skill's page
  await page.screenshot({ path: shotPath('screenshots/q747/touch-568x320-page-add-idle.png') })
  await page.keyboard.down('Enter'); await page.waitForTimeout(300) // (mid-hold: well under the hold's length; shot while still held)
  await page.screenshot({ path: shotPath('screenshots/q747/touch-568x320-page-add-holding.png') })
  await page.keyboard.up('Enter')
  await page.close()
}
console.log('q747', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
await browser.close(); await server.close()

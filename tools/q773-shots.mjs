// Q773 screenshots (the opening of a new game, Pavel 2026-11-30): each establishing shot of the home village (the Utopia world: whole), the storm coming, the dust cover, the battered village after, the Mayor's briefing. Desktop 1280x720 and touch 844x390.
// Also checks a reload in the middle of the opening (nothing saved, a brand-new world again) and prints what it measured (docks built, skiffs, trade ships in the shots; the world's switch).
// Writes screenshots/q773/<date>-*.png (shotPath). Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q773-shots.mjs     (ONLY=desktop | touch: one size; ROUND=name suffix)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q773', { recursive: true })
const server = await createServer({ server: { port: 5773 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const out = {}
const sfx = process.env.ROUND ? `-${process.env.ROUND}` : ''
const run = async (label, viewport, query) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q773')) { localStorage.clear(); sessionStorage.setItem('q773', '1') } } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`) })
  await page.goto(`${base}?seed=1&notitle&opening${query}`)
  await page.waitForFunction(() => window.__spike?.openingPhase?.(), null, { timeout: 180000 })
  await page.waitForTimeout(2500)
  const shot = async (name, phase, u, wait = 2200) => {
    const ok = await page.evaluate(([p, k]) => window.__spike.openingSeek(p, k), [phase, u])
    await page.waitForTimeout(wait)
    const info = await page.evaluate(() => window.__spike.openingPhase())
    out[`${label}-${name}`] = info ? { phase: info.phase, shot: info.shot, cover: info.cover, utopia: info.utopia, docks: info.docks, skiffs: info.skiffs, ships: info.ships, following: info.following, storm: info.storm } : { ok }
    await page.screenshot({ path: shotPath(`screenshots/q773/${label}-${name}${sfx}.png`) })
  }
  await shot('1-wide', 'establishing', 0.5 / 4 + 0.0)
  await shot('2-docks', 'establishing', 1.5 / 4)
  await shot('3-trader', 'establishing', 2.5 / 4)
  await shot('4-plaza', 'establishing', 3.5 / 4)
  await shot('5-storm-far', 'storm', 0.12, 1500)
  await shot('6-storm-near', 'storm', 0.45, 1500)
  await shot('7-storm-dark', 'storm', 0.78, 1200)
  await shot('8-cover', 'trash', 0.0, 900)
  await shot('9-after', 'after', 0.25)
  await shot('9b-after-late', 'after', 0.9)
  // the Mayor: let the real clock carry it through the end of `after`
  await page.evaluate(() => window.__spike.openingSeek('after', 0.97))
  await page.waitForFunction(() => !window.__spike.openingPhase(), null, { timeout: 60000 })
  await page.waitForTimeout(2500)
  out[`${label}-mayor`] = await page.evaluate(() => ({ talk: window.__spike.talk() }))
  await page.screenshot({ path: shotPath(`screenshots/q773/${label}-10-mayor${sfx}.png`) })
  await ctx.close()
}
// a reload in the middle of the opening: nothing of the world was saved (no seed-1 world keys), so the page starts a brand-new world: the Mayor's intro waits at the home dock
const reloadCheck = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q773r')) { localStorage.clear(); sessionStorage.setItem('q773r', '1') } } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`reload pageerror: ${e.message}`))
  await page.goto(`${base}?seed=1&notitle&opening`)
  await page.waitForFunction(() => window.__spike?.openingPhase?.(), null, { timeout: 180000 })
  await page.waitForTimeout(1500)
  for (const [ph, u] of [['storm', 0.5], ['trash', 0.5], ['after', 0.5]]) { await page.evaluate(([p, k]) => window.__spike.openingSeek(p, k), [ph, u]); await page.waitForTimeout(1500) }
  const keys = (pg = page) => pg.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('seed1') || k.includes(':v1:')).sort())
  const before = await keys()
  const ctx0 = await browser.newContext({ viewport: { width: 1280, height: 720 } }) // the baseline: what a plain boot writes by itself
  const base0 = await ctx0.newPage()
  await base0.goto(`${base}?seed=1&notitle`)
  await base0.waitForFunction(() => window.__spike?.talk, null, { timeout: 180000 })
  await base0.waitForTimeout(2500)
  const plainBoot = await keys(base0)
  await ctx0.close()
  await page.goto(`${base}?seed=1&notitle`)
  await page.waitForFunction(() => window.__spike?.talk, null, { timeout: 180000 })
  await page.waitForTimeout(2500)
  const after = await keys()
  out.reload = { savedWorldKeysDuringOpening: before, sameAsAPlainBoot: JSON.stringify(before) === JSON.stringify(plainBoot), plainBoot, talkAfterReload: await page.evaluate(() => window.__spike.talk()?.node ?? null), openingAfterReload: await page.evaluate(() => window.__spike.openingPhase() ?? null), keysAfterReload: after.length }
  await ctx.close()
}
// Skip (Backspace) goes to the next phase: establishing -> storm -> trash (-> after, once the world is switched) -> the Mayor
const skipCheck = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q773s')) { localStorage.clear(); sessionStorage.setItem('q773s', '1') } } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`skip pageerror: ${e.message}`))
  await page.goto(`${base}?seed=1&notitle&opening`)
  await page.waitForFunction(() => window.__spike?.openingPhase?.(), null, { timeout: 180000 })
  await page.waitForTimeout(3000)
  const seen = []
  for (let i = 0; i < 8; i++) {
    const ph = await page.evaluate(() => window.__spike.openingPhase()?.phase ?? 'ended')
    seen.push(ph)
    if (ph === 'ended') break
    await page.keyboard.down('Backspace'); await page.waitForTimeout(200); await page.keyboard.up('Backspace')
    await page.waitForTimeout(2500)
  }
  out.skip = { phases: seen, talk: await page.evaluate(() => window.__spike.talk()?.node ?? null) }
  await ctx.close()
}
if (!process.env.ONLY || process.env.ONLY === 'reload') await reloadCheck()
if (!process.env.ONLY || process.env.ONLY === 'skip') await skipCheck()
const only = process.env.ONLY
if (only === 'reload' || only === 'skip') { /* only that check */ } else if (!only || only === 'desktop') await run('desktop', { width: 1280, height: 720 }, '')
if (!only || only === 'touch') await run('touch', { width: 844, height: 390 }, '&touch')
console.log(JSON.stringify(out, null, 1))
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

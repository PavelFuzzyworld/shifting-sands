// Q529 screenshots: the touch help during a fight (3 phone sizes): the gesture labels stand above the fight HUD block. Writes screenshots/q529/*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q529-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q529', { recursive: true })
const server = await createServer({ server: { port: 5529 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [w, h] of [[800, 330], [667, 375], [844, 390]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?scene=battle&seed=1&touch`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(4800)
  await page.keyboard.down('Enter'); await page.waitForFunction(() => { const f = window.__spike.fight(); return !f || !f.aim }, null, { timeout: 120000 }); await page.evaluate(() => { window.__spike.endShowNow(); if (window.__spike.fight()?.mode !== 'outcome') window.__spike.closeAimNow() }); await page.keyboard.up('Enter') // (Q585: the action is shown first, the panel comes back after it: finish the show, close the panel)
  await page.evaluate(() => window.__spike.setControls(true))
  await page.waitForTimeout(900)
  await page.screenshot({ path: shotPath(`screenshots/q529/touch-${w}x${h}-fight-help.png`) })
  await ctx.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

// Q825 screenshots (the opening's credit cards, Pavel 2026-11-30): one frame per card at its fully visible moment (desktop 1280x720), the title card on a phone in portrait (390x844), the jam card with the text fallback is NOT shown (GAME_OFF_IMAGE).
// Writes screenshots/q825/<date>-*.png. Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q825-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q825', { recursive: true })
const server = await createServer({ server: { port: 5825 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const L = 5.5, N = 4 // (TUNING.opening.shotLength, shots)
const run = async (label, viewport, query, cards) => {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('q825')) { localStorage.clear(); sessionStorage.setItem('q825', '1') } } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${label} pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`) })
  await page.goto(`${base}?seed=1&notitle&opening${query}`)
  await page.waitForFunction(() => window.__spike?.openingPhase?.(), null, { timeout: 180000 })
  await page.waitForTimeout(2500)
  for (const [i, name, tIn] of cards) {
    await page.evaluate((k) => window.__spike.openingSeek('establishing', k), (i * L + tIn) / (N * L))
    await page.waitForTimeout(500)
    const info = await page.evaluate(() => window.__spike.openingPhase())
    console.log(label, name, 'shot', info?.shot, 'card', info?.card, 't', info?.t)
    await page.screenshot({ path: shotPath(`screenshots/q825/${label}-${name}.png`) })
  }
  await ctx.close()
}
await run('desktop', { width: 1280, height: 720 }, '', [[0, '1-game-off', 2.6], [1, '2-littlejs', 2.8], [2, '3-title', 2.8]])
await run('phone', { width: 390, height: 844 }, '&touch', [[2, '3-title', 2.8], [0, '1-game-off', 2.6]])
console.log(errors.length ? `ERRORS ${errors.join(' | ')}` : 'no page errors')
await browser.close(); await server.close()

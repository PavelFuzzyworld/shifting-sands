// Q746 screenshots: every touch village screen has five row places in one column (the compact layout; the status line on the title's line) on phones.
// Per size: the top screen at a real dock (no status line, Q725), the Harbour master, the Inn and the Store (the purse on the title line).
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q746-shots.mjs. Output: screenshots/q746/<date>-<w>x<h>-<screen>.png
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q746', { recursive: true })
const server = await createServer({ server: { port: 5746 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = []
for (const [w, h] of [[800, 330], [667, 375], [844, 390], [568, 320]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); sessionStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${w}x${h}: ${e.message}`))
  await page.goto(`${base}?scene=village-harbour&touch`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.evaluate(() => window.__spike.advance(1))
  await page.waitForFunction(() => window.__spike?.visit().dialUp, null, { timeout: 120000, polling: 100 })
  await page.evaluate(() => window.__spike.earn('bounty', 45))
  await page.waitForTimeout(1800)
  const shot = (n) => page.screenshot({ path: shotPath(`screenshots/q746/${w}x${h}-${n}.png`) })
  await shot('top')
  for (const sc of ['harbour', 'inn', 'store']) {
    await page.evaluate((r) => window.__spike.dockRow(r), sc)
    await page.waitForFunction((r) => window.__spike?.visit().screen === r, sc, { timeout: 30000, polling: 100 }).catch(() => errors.push(`${w}x${h}: no ${sc} screen`))
    await page.waitForTimeout(900)
    console.log(w, h, sc, JSON.stringify((await page.evaluate(() => window.__spike.visit())).choices.map((c) => c.id)))
    await shot(sc)
    await page.evaluate(() => window.__spike.dockRow('back')); await page.waitForTimeout(600)
  }
  await ctx.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

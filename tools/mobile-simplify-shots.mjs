// Touch play HUD screenshots (2026-11-21, simplified mobile view): three phone sizes, help off / on, and an old save with showControls: true (must start with help off).
// Run: CHROME_PATH=<chrome-headless-shell> node tools/mobile-simplify-shots.mjs   (writes screenshots/mobile-simplify/*.png)
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/mobile-simplify', { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const hideBanner = () => document.querySelectorAll('div').forEach((d) => { if (/New version/.test(d.textContent) && d.style.position === 'fixed') d.remove() })
for (const [vw, vh] of [[852, 393], [800, 330], [667, 375]]) {
  for (const mode of ['help-off', 'help-on', 'old-save']) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    await ctx.addInitScript((m) => { navigator.getGamepads = () => []; try { localStorage.clear(); if (m === 'old-save') localStorage.setItem('shift.settings.v1', JSON.stringify({ rumbleStrength: 100, invertY: true, showControls: true })) } catch {} }, mode)
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    await page.goto(`${base}?seed=1&nointro`)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
    await page.waitForTimeout(8000)
    await page.waitForFunction(() => window.__spike, null, { timeout: 60000 }) // (a dev-server reload while someone edits the source)
    if (mode === 'help-on') await page.evaluate(() => window.__spike.setControls(true))
    await page.evaluate(hideBanner)
    await page.waitForTimeout(800)
    await page.screenshot({ path: shotPath(`screenshots/mobile-simplify/${vw}x${vh}-${mode}.png`) })
    await ctx.close()
  }
}
console.log('errors', errors)
await browser.close(); await server.close()

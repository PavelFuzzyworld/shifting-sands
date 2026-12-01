// Q828 screenshots: the cannons' zones as lines. Writes screenshots/q828/<date>-<label>-NN.png (label = argv[2], default 'after'): the battle scene, the fight on, a short frame sequence
// (the ships move: the pirate stalks you) so a flicker would show between frames. CHROME_PATH as for the other shot tools.
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const label = process.argv[2] ?? 'after', scene = process.argv[3] ?? 'battle'
mkdirSync('screenshots/q828', { recursive: true })
const server = await createServer({ server: { port: 5828 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(`${base}?scene=${scene}&seed=1`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(6000)
// out of the panel (hold Enter on Back to the helm), then sail on so both ships move
for (let i = 0; i < 10 && (await page.evaluate(() => window.__spike.fight()?.ui?.entry)) !== 'leave'; i++) { await page.keyboard.press('ArrowUp'); await page.waitForTimeout(300) }
await page.keyboard.down('Enter'); await page.waitForFunction(() => { const f = window.__spike.fight(); return !f || !f.aim }, null, { timeout: 30000 }).catch((e) => console.log('leave failed', e.message)); await page.keyboard.up('Enter')
await page.keyboard.down('ArrowUp'); await page.keyboard.down('ArrowRight')
await page.waitForTimeout(2500)
for (let i = 0; i < 5; i++) {
  await page.screenshot({ path: shotPath(`screenshots/q828/${label}-${String(i).padStart(2, '0')}.png`) })
  await page.waitForTimeout(700)
}
console.log('errors', errors)
await browser.close(); await server.close()

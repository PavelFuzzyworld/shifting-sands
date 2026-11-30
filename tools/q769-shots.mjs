// Q769 slice 2 screenshots: the builder-mayor scene (the Mayor screen with 'Ask Otto about the lighthouse', its held ring, his talk, the Quests tab before and after he comes aboard). Writes screenshots/q769/<date>-*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q769-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q769', { recursive: true })
const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear(); sessionStorage.clear() } catch {} })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(`${base}?scene=builder-mayor`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(6000)
const shot = (name) => page.screenshot({ path: shotPath(`screenshots/q769/${name}.png`) })
await shot('mayor-row') // the Mayor screen: the first enabled row is selected
await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400) // (the race rows come first at Goldbar: the builder's row is the third)
await shot('mayor-row-focus')
await page.keyboard.down('Enter'); await page.waitForTimeout(1500)
await shot('mayor-row-hold') // the ring filling
await page.waitForTimeout(1500); await page.keyboard.up('Enter'); await page.waitForTimeout(1500)
await shot('talk')
await page.keyboard.press('Escape').catch(() => {})
for (let i = 0; i < 6; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(700) }
await page.waitForTimeout(800)
await shot('after-talk')
await page.keyboard.press('KeyQ'); await page.waitForTimeout(1200)
await shot('quests') // (aboard: 'Take Otto to the fallen lighthouse'; before asking it reads 'Find a builder for the lighthouse')
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

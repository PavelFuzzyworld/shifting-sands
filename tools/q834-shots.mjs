// Q834 (seams between terrain chunks): dusk, a low camera on a chunk edge over the dunes, right after a debug forward scrub of the sand (so the chunks lag differently); prints the seam probe
// (__spike.seams(): worst height step between neighbours' shared edge rows) and writes screenshots/q834/<date>-<LABEL>-N.png. Run: LABEL=after CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q834-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const label = process.env.LABEL ?? 'after'
mkdirSync('screenshots/q834', { recursive: true })
const server = await createServer({ server: { port: 5234 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro&notitle`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
await page.evaluate((tod) => { window.__spike.setTime(tod); window.__spike.teleport(150, 380, 1.2) }, Number(process.env.TOD ?? 290))
await page.waitForTimeout(4000)
await page.keyboard.down('Backquote'); await page.keyboard.down('Period')
await page.waitForTimeout(4000)
await page.keyboard.up('Period'); await page.keyboard.up('Backquote')
const seams = []
for (let n = 0; n < 4; n++) {
  seams.push(await page.evaluate(() => window.__spike.seams()))
  await page.waitForTimeout(700)
}
console.log('seams', JSON.stringify(seams))
console.log('remesh', JSON.stringify(await page.evaluate(() => window.__spike.sand().remesh))) // (chunks, total ms, most in one frame)
const w = [288, 192], spots = [[w[0] - 6, w[1] + 20], [w[0] + 6, w[1] + 40], [w[0] + 30, w[1] - 6], [w[0] - 30, w[1] + 6]] // (the chunk corner where seed 1's worst lingering seam was found, and three more spots round it)
for (let i = 0; i < spots.length; i++) {
  await page.evaluate(async ([x, z]) => { const { heightAt } = await import('/src/sim/terrain.ts'); window.__spike.focus(x, heightAt(1, x, z) + 1, z) }, spots[i])
  await page.waitForTimeout(1200)
  await page.screenshot({ path: shotPath(`screenshots/q834/${label}-${i + 1}.png`) })
}
console.log(errors.length ? errors.join('\n') : 'no page errors')
await browser.close(); await server.close()

// Screenshots of every test scene (PLAN §9) into screenshots/scenes/<name>.png: the scene is staged with ?scene=<name>&auto,
// its script is fast-forwarded (no rendering) to a few seconds in, and the frame is captured. Needs CHROME_PATH like tools/spike.mjs.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/screenshots.mjs [scene-name ...]
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const names = process.argv.slice(2)
const server = await createServer({ server: { port: 5197 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:5197${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
mkdirSync('screenshots/scenes', { recursive: true })
// Every scene in src/sim/testScenes.ts, unless names are given on the command line.
const all = [...readFileSync('src/sim/testScenes.ts', 'utf8').matchAll(/^\s*\{ name: '([\w-]+)'/gm)].map((m) => m[1])
const list = names.length ? names : all
for (const name of list) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => { navigator.getGamepads = () => [] }) // the headless browser reports a phantom pad
  await page.goto(`${base}?scene=${name}&auto`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 30000 })
  await page.evaluate(() => window.__spike.advance(6))
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `screenshots/scenes/${name}.png` })
  console.log(name, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  await page.close()
}
await browser.close()
await server.close()

// The README's pictures (docs/images/*.jpg), made reproducibly. Eleven come from the Steam screenshots (marketing/steam/screenshots/*.png, made by
// tools/store-shots.mjs from marketing/shots.json, scaled to 1280 wide); three are taken here in the browser (world map, Almanac, phone).
// Run: npm run readme:images [-- --steam]   (--steam first re-takes the eleven Steam shots; else the PNGs on disk are reused)
// Needs ffmpeg on the PATH and CHROME_PATH=<chrome-headless-shell> (else Playwright's own browser).
import { rmSync, mkdirSync, mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const OUT = 'docs/images'
const STEAM = 'marketing/steam/screenshots'
mkdirSync(OUT, { recursive: true })
const FROM_STEAM = { 'dunes-dusk': '08-dunes-dusk', 'harbor-noon': '04-harbor-noon', 'village-night': '05-village-night', fight: '03-standoff', 'village-menu': '06-village-menu', lighthouse: '07-lighthouse', 'village-tour': '02-village-tour', 'new-game': '01-new-game', storm: '13-storm-wall', houseboats: '14-houseboats', race: '15-race' }
const run = (cmd, args) => { const r = spawnSync(cmd, args, { stdio: 'inherit' }); if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`) }
const jpg = (input, name, width) => run('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-vf', `scale=${width}:-2:flags=lanczos`, '-q:v', '3', `${OUT}/${name}.jpg`])

if (process.argv.includes('--steam')) run('node', ['tools/store-shots.mjs', '--store', 'steam', ...Object.values(FROM_STEAM)])
for (const [name, src] of Object.entries(FROM_STEAM)) {
  if (!existsSync(`${STEAM}/${src}.png`)) throw new Error(`missing ${STEAM}/${src}.png (run with --steam)`)
  jpg(`${STEAM}/${src}.png`, name, 1280)
  console.log('image', name, 'from', src)
}

const tmp = mkdtempSync(join(tmpdir(), 'readme-images-'))
const server = await createServer({ server: { port: 5204 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const hideBanner = () => document.querySelectorAll('div').forEach((d) => { if (/New version/.test(d.textContent) && d.style.position === 'fixed') d.remove() })

async function browserShot(name, { viewport, scale = 1, query, touch = false, width, prep, settle = 2500 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, ...(touch ? { hasTouch: true, isMobile: true } : {}) })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('readmeImages')) { localStorage.clear(); sessionStorage.setItem('readmeImages', '1') } } catch {} })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}${query}&shot`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await page.waitForTimeout(settle)
  await prep(page)
  await page.evaluate(hideBanner)
  await page.waitForTimeout(1500)
  const png = join(tmp, `${name}.png`)
  await page.screenshot({ path: png })
  jpg(png, name, width)
  console.log('image', name, errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
  if (errors.length) process.exitCode = 1 // (a page error fails the run, though the picture is still written)
  await ctx.close()
}

// The world map on parchment with its legend (the marks page), every village found.
await browserShot('world-map', {
  viewport: { width: 1280, height: 720 }, query: '?seed=1&nointro', width: 1280,
  prep: async (page) => { await page.evaluate(() => { window.__spike.exploreAll(6000); window.__spike.showMap(); window.__spike.setLegend('marks', 0) }) },
})
// The Logbook on the Almanac tab, open at the big cats entry (scene almanac: every entry found).
await browserShot('almanac', {
  viewport: { width: 1280, height: 720 }, query: '?scene=almanac', width: 1280, settle: 5000,
  prep: async (page) => {
    await page.evaluate(() => window.__spike.openAlmanac('cats'))
    await page.waitForFunction(() => window.__spike.almanac().view, null, { timeout: 30000 })
  },
})
// A phone in landscape: touch UI, sailing in the open, minimap + four buttons + throttle lever, help off.
await browserShot('phone', {
  viewport: { width: 844, height: 390 }, scale: 2, touch: true, query: '?seed=1&nointro&touch', width: 1100, settle: 6000,
  prep: async (page) => { await page.evaluate(() => { const s = window.__spike; const p = s.shipPos(); s.teleport(p.x + 350, p.z - 350, 0.8); s.exploreAll(900); s.setControls(false); s.advance(4) }) },
})
await browser.close(); await server.close(); rmSync(tmp, { recursive: true, force: true })

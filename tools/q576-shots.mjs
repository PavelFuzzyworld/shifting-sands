// Q576 screenshots: an Almanac entry with its picture (scene almanac, the Logbook open on the Almanac): the picture beside the text at 1280x720, 852x393 (desktop) and 800x330 (touch),
// into screenshots/q576/ (dated). Needs the baked pictures (`npm run bake:almanac`); the dev server serves them from .almanac/.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5276 }, logLevel: 'error' })
await server.listen()
const root = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const runs = [
  ['desktop1280', { viewport: { width: 1280, height: 720 } }],
  ['desktop852', { viewport: { width: 852, height: 393 } }],
  ['phone800', { viewport: { width: 800, height: 330 }, hasTouch: true, isMobile: true }],
]
const ids = (process.argv[2] ?? 'cats,liners,villages').split(',')
const only = process.argv[3] // (optional: only the viewports whose name contains this)
for (const [name, opts] of runs) {
  if (only && !name.includes(only)) continue
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`))
  await page.goto(`${root}?scene=almanac`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(4000)
  await page.evaluate(() => window.__spike.openAlmanac())
  await page.waitForTimeout(500)
  await page.screenshot({ path: shotPath(`screenshots/q576/${name}-list.png`) }) // (the list: the panel's size at this screen, for comparison)
  for (const id of ids) {
    await page.evaluate((i) => window.__spike.openAlmanac(i), id)
    await page.waitForTimeout(1200) // (the picture loads on demand: the first draw has none, the next has it)
    await page.screenshot({ path: shotPath(`screenshots/q576/${name}-${id}.png`) })
    const q = await page.evaluate(() => window.__spike.quests())
    console.log(name, id, JSON.stringify(q.rows.map((r) => r.label)))
    if (q.rows.length > 1) { await page.evaluate(() => window.__spike.chooseQuestRow(0)); await page.waitForTimeout(400); await page.screenshot({ path: shotPath(`screenshots/q576/${name}-${id}-more.png`) }) }
    await page.evaluate(() => { const r = window.__spike.quests().rows; window.__spike.chooseQuestRow(r.length - 1) }) // (Back)
    await page.waitForTimeout(300)
  }
  await ctx.close()
}
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

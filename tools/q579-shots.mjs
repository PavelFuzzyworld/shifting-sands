// Q579 screenshots: the desktop hub menus on SHORT windows (852x393, 800x600) and the normal 1280x720: every Logbook tab (scene almanac: every entry found, the Logbook open), an opened Almanac entry,
// the village dial (docked at the home village) and its Harbour master list. Run: node tools/q579-shots.mjs [viewport-name]. Output: screenshots/q579/<date>-<viewport>-<what>.png
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5579 }, logLevel: 'error' })
await server.listen()
const root = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const runs = [['d852x393', 852, 393], ['d800x600', 800, 600], ['d1280x720', 1280, 720]]
const only = process.argv[2]
const open = async (w, h, query) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  await page.goto(root + query)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(4000)
  return { ctx, page }
}
await Promise.all(runs.filter(([n]) => !only || n.includes(only)).map(async ([name, w, h]) => {
  const shot = (n) => shotPath(`screenshots/q579/${name}-${n}.png`)
  {
    const { ctx, page } = await open(w, h, '?scene=almanac')
    const tabs = await page.evaluate(() => window.__spike.quests().tabs)
    for (let i = 0; i < tabs.length; i++) {
      await page.evaluate((k) => window.__spike.setBookTab(k), i)
      await page.waitForTimeout(500)
      await page.screenshot({ path: shot(`logbook-${i}-${tabs[i]}`) })
    }
    await page.evaluate(() => window.__spike.openAlmanac('pirates'))
    await page.waitForTimeout(600)
    await page.screenshot({ path: shot('almanac-entry') })
    await ctx.close()
  }
  {
    const { ctx, page } = await open(w, h, '?seed=1&nointro')
    await page.evaluate(() => window.__spike.dockedNow(0, 0))
    await page.waitForTimeout(1500)
    await page.screenshot({ path: shot('dial') })
    await page.evaluate(() => window.__spike.dockRow('harbour'))
    await page.waitForTimeout(800)
    await page.screenshot({ path: shot('harbour') })
    await page.evaluate(() => window.__spike.dockRow('ships'))
    await page.waitForTimeout(800)
    await page.screenshot({ path: shot('ships') })
    await ctx.close()
  }
  console.log(name, 'done')
}))
await browser.close(); await server.close()

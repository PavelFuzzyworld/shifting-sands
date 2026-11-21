// Q544 / Q547 screenshots: the Almanac tab (scene almanac: every entry found, the Logbook open on it): the list, an opened entry (and its second page), the unlock notice
// (free sailing, __spike.unlockAlmanac('cats')) and the Logbook opening straight at the entry. Phones 800x330 and 667x375 (touch), a desktop 1280x720 (keys, and an Xbox pad for the notice's glyph).
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5244 }, logLevel: 'error' })
await server.listen()
const root = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const runs = [
  ['phone800', { viewport: { width: 800, height: 330 }, hasTouch: true, isMobile: true }, ''],
  ['phone667', { viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true }, ''],
  ['desktop', { viewport: { width: 1280, height: 720 } }, ''],
  ['desktop-xbox', { viewport: { width: 1280, height: 720 } }, '&pad=xbox'],
]
const BOOK_BUTTON = { phone800: [697, 40], phone667: [564, 40] }
const open = async (browser, opts, url, name) => {
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`))
  await page.goto(url)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(5000)
  return { ctx, page }
}
const only = process.argv[2] // (optional: run only the viewports whose name contains this)
for (const [name, opts, extra] of runs) {
  if (only && !name.includes(only)) continue
  const shotName = (n) => shotPath(`screenshots/q544/${name}-${n}.png`)
  if (!name.endsWith('xbox')) {
    const { ctx, page } = await open(browser, opts, `${root}?scene=almanac${extra}`, name)
    await page.screenshot({ path: shotName('1-list') })
    console.log(name, 'list', JSON.stringify(await page.evaluate(() => { const q = window.__spike.quests(); return { open: q.open, page: q.page, rows: q.rows.map((r) => r.label + (r.note ? ` [${r.note}]` : '')) } })))
    for (const id of ['pirates', 'storms']) {
      await page.evaluate((i) => window.__spike.openAlmanac(i), id)
      await page.waitForTimeout(500)
      await page.screenshot({ path: shotName(`2-entry-${id}`) })
      const q = await page.evaluate(() => window.__spike.quests())
      console.log(name, id, JSON.stringify(q.rows.map((r) => r.label)))
      if (q.rows.length > 1) { await page.evaluate(() => window.__spike.chooseQuestRow(0)); await page.waitForTimeout(400); await page.screenshot({ path: shotName(`3-entry-${id}-more`) }) }
    }
    if (opts.hasTouch) await page.evaluate(() => { const r = window.__spike.quests().rows; window.__spike.chooseQuestRow(r.length - 1) }) // (Back; a key press would switch a phone to the keyboard layout)
    else await page.keyboard.press('Escape') // (an entry: Escape goes back to the list)
    await page.waitForTimeout(400)
    console.log(name, 'after Esc', JSON.stringify(await page.evaluate(() => ({ view: window.__spike.almanac().view, open: window.__spike.quests().open }))))
    await page.screenshot({ path: shotName('4-back-to-list') })
    await ctx.close()
  }
  { // the notice: scene almanac-notice (sailing, the big cats just found: nothing else near to say anything); R1 / Q / the Book button opens the book on the entry
    const { ctx, page } = await open(browser, opts, `${root}?scene=almanac-notice${extra}`, name)
    await page.waitForTimeout(2500)
    await page.screenshot({ path: shotName('5-notice') })
    console.log(name, 'notice', JSON.stringify(await page.evaluate(() => window.__spike.almanac())))
    if (opts.hasTouch) await page.touchscreen.tap(...BOOK_BUTTON[name]); else await page.keyboard.press('q') // (touch: the Book button; a key press would switch the screen to the keyboard layout)
    await page.waitForTimeout(800)
    await page.screenshot({ path: shotName('6-q-opens-entry') })
    console.log(name, 'after q', JSON.stringify(await page.evaluate(() => ({ view: window.__spike.almanac().view, tab: window.__spike.quests().page, unread: window.__spike.almanac().unread }))))
    await ctx.close()
  }
}
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

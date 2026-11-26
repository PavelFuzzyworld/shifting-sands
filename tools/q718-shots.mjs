// Q718: the Logbook's Purse tab is a scrolled list like the Log: 40 ledger lines are earned, the tab opens on the newest, Down x 12 scrolls it. Two screenshots.
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q718-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5218 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
await page.goto(`${base}?seed=1&notitle&nointro`)
await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
await page.evaluate(() => { const kinds = ['loot', 'bounty', 'salvage', 'timber']; for (let i = 0; i < 40; i++) window.__spike.earnCoins(10 + i, kinds[i % 4]) })
await page.waitForTimeout(4000)
await page.evaluate(() => { const sp = window.__spike; sp.openBookTab(sp.quests().tabs.indexOf('purse')) }); await page.waitForTimeout(800)
out.top = await page.evaluate(() => { const q = window.__spike.quests(); return { rows: q.rows?.length, first: q.first, limit: q.limit, marks: q.marks } })
await page.screenshot({ path: shotPath('screenshots/q718-purse-top.png') })
for (let i = 0; i < 12; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(120) }
await page.waitForTimeout(400)
out.scrolled = await page.evaluate(() => { const q = window.__spike.quests(); return { first: q.first, sel: q.sel, marks: q.marks } })
await page.screenshot({ path: shotPath('screenshots/q718-purse-scrolled.png') })
console.log(JSON.stringify(out)); if (errors.length) console.log('ERRORS', errors)
await browser.close(); await server.close()

// Q631 (Pavel 2026-11-22): the pause menu's Send performance report row: a toast at once, the row gone while it sends (back only if the send fails). Local dev server only. Run: CHROME_PATH=<chrome-headless-shell> node tools/q631-report.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
const server = await createServer({ server: { port: 5631 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => console.log('ERR', e.message))
await page.goto(`${base}?scene=drive-flat&perfreport`)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(1500)
await page.keyboard.press('KeyP'); await page.waitForTimeout(500)
const rows = await page.evaluate(() => window.__spike.pauseRows())
console.log('rows', rows)
await page.evaluate((i) => window.__spike.setMenu(i), rows.indexOf('perfReport'))
await page.keyboard.press('Enter'); await page.waitForTimeout(400)
console.log('right after: rows', await page.evaluate(() => window.__spike.pauseRows()), 'toasts', await page.evaluate(() => window.__spike.toasts()))
await page.screenshot({ path: '/private/tmp/claude-501/-Users-pavel-code-shift/d6192bc2-5998-4168-8cdc-64f15d374874/scratchpad/q631.png' })
await page.waitForFunction(() => window.__spike.toasts().some((t) => t.startsWith('Sent') || t.includes('failed')), null, { timeout: 120000 })
console.log('later: rows', await page.evaluate(() => window.__spike.pauseRows()), 'toasts', await page.evaluate(() => window.__spike.toasts()))
await browser.close(); await server.close()

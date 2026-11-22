// Q609 end-to-end check of "send to Claude" (local runs): in a headless dev server, F8 + a note, then a fake pad's L1 + Share (Q614; L1 held past the tap time, so debug mode is on and must NOT be in the picture), each must drop a PNG + JSON into
// screenshots/inbox/; then ?restore=<stem> must put the saves back and open the address. Prints the files; fails loudly on a problem. Look at the PNGs yourself.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q609-shots.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const INBOX = 'screenshots/inbox'
const before = new Set(existsSync(INBOX) ? readdirSync(INBOX) : [])
const fresh = () => (existsSync(INBOX) ? readdirSync(INBOX) : []).filter((f) => !before.has(f)).sort()
const server = await createServer({ server: { port: 5609 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}/`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const problems = [], errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
// a fake pad: idle until window.__fakePad says otherwise (L1 = 4, Share = 8)
await ctx.addInitScript(() => {
  window.__fakePad = { l1: false, share: false }
  navigator.getGamepads = () => {
    const f = window.__fakePad, buttons = Array.from({ length: 18 }, (_, i) => ({ pressed: false, touched: false, value: 0 }))
    buttons[4] = { pressed: f.l1, touched: f.l1, value: f.l1 ? 1 : 0 }
    buttons[8] = { pressed: f.share, touched: f.share, value: f.share ? 1 : 0 }
    return [{ id: 'Fake DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), axes: [0, 0, 0, 0], buttons, vibrationActuator: null }]
  }
})
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
await page.goto(`${base}?seed=3&notitle`)
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
await page.waitForTimeout(4000)
await page.evaluate(() => localStorage.setItem('q609-marker', 'restored-ok'))

// 1. F8 + a note
await page.keyboard.press('F8')
await page.waitForSelector('input[placeholder^="Note for Claude"]', { timeout: 30000 })
await page.keyboard.type('the stranded fella will not board')
await page.keyboard.press('Enter')
const waitFiles = async (n) => { for (let i = 0; i < 120 && fresh().length < n; i++) await page.waitForTimeout(500) }
await waitFiles(2)
let got = fresh()
console.log('after F8:', got)
if (got.length !== 2) problems.push(`F8: expected a .png + .json, got ${got.join(', ')}`)
const stem1 = got.find((f) => f.endsWith('.json'))?.replace('.json', '')
const st = stem1 && JSON.parse(readFileSync(`${INBOX}/${stem1}.json`, 'utf8'))
if (st) {
  console.log('state:', JSON.stringify({ ...st, saves: Object.keys(st.saves).length + ' keys' }).slice(0, 600))
  if (st.note !== 'the stranded fella will not board') problems.push(`note: ${st.note}`)
  if (st.saves['q609-marker'] !== 'restored-ok') problems.push('the saves miss the marker')
  if (st.game?.seed !== 3) problems.push(`seed ${st.game?.seed}`)
  if (!Array.isArray(st.game?.debug) || st.game.debug.length < 8 || !String(st.game.debug[0]).startsWith('chunks')) problems.push(`game.debug: ${JSON.stringify(st.game?.debug)?.slice(0, 200)}`)
  else console.log('game.debug:', st.game.debug.slice(0, 3))
}
const typedIntoGame = await page.evaluate(() => window.__spike.fight?.() !== undefined && false)
void typedIntoGame

// 2. the pad: L1 held (past the tap time: debug mode is on), then Share
await page.evaluate(() => { window.__fakePad.l1 = true })
await page.waitForTimeout(1500)
await page.evaluate(() => { window.__fakePad.share = true })
await page.waitForTimeout(600)
await page.evaluate(() => { window.__fakePad = { l1: false, share: false } })
await waitFiles(4)
got = fresh()
console.log('after the pad chord:', got)
if (got.length !== 4) problems.push(`pad: expected 4 files, got ${got.length}`)
// the chord's Share press must not open the map: a third drop (F8, no note) records the screens a moment later
await page.waitForTimeout(1000)
await page.keyboard.press('F8')
await page.waitForSelector('input[placeholder^="Note for Claude"]', { timeout: 30000 })
await page.keyboard.press('Escape')
await waitFiles(6)
got = fresh()
const third = got.filter((f) => f.endsWith('.json')).at(-1)
const screens = third && JSON.parse(readFileSync(`${INBOX}/${third}`, 'utf8')).game.screens
console.log('screens after the chord:', JSON.stringify(screens))
if (!screens || screens.map !== false) problems.push('the Share press of the chord opened the map')

// 3. restore: clear, restore the first drop, check the marker and the address
await page.evaluate(() => localStorage.clear())
await page.goto(`${base}?restore=${stem1}`)
await page.waitForURL((u) => !u.search.includes('restore'), { timeout: 60000 })
await page.waitForFunction(() => window.__spike, null, { timeout: 120000 })
const marker = await page.evaluate(() => localStorage.getItem('q609-marker'))
console.log('restored to', page.url(), 'marker', marker)
if (marker !== 'restored-ok') problems.push('restore did not put the saves back')
if (!page.url().includes('seed=3')) problems.push(`restore opened ${page.url()}`)

await browser.close()
await server.close()
const realErrors = errors.filter((e) => !e.includes('?restore='))
if (realErrors.length) console.log(realErrors.join('\n'))
if (problems.length) { console.log('PROBLEMS:\n' + problems.join('\n')); process.exit(1) }
console.log('ok')

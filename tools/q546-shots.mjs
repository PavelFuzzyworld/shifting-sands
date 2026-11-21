// Q546 screenshots + check: taking the Mayor's lumber job with lumber aboard hands NOTHING over; the Mayor's screen then offers "I've got your lumber right here", and only that builds the dock.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5198 }, logLevel: 'error' })
await server.listen()
const url = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
await page.goto(url)
await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
await page.waitForTimeout(4000)
const vi = Number(process.argv[2] ?? 1)
const dial = () => page.evaluate(() => window.__spike.dial())
const fail = (m) => { console.log('FAIL', m); process.exitCode = 1 }
console.log('shout', await page.evaluate((v) => window.__spike.shoutAt(v, [], 2), vi))
await page.waitForTimeout(1500)
await page.evaluate(() => window.__spike.dockRow('mayor')); await page.waitForTimeout(800)
let d = await dial(); console.log('1 mayor', JSON.stringify(d))
await page.screenshot({ path: shotPath('screenshots/q546/1-mayor-ask.png') })
await page.evaluate(() => window.__spike.dockRow('task')); await page.waitForTimeout(2500)
d = await dial(); console.log('2 after ask', JSON.stringify(d))
await page.screenshot({ path: shotPath('screenshots/q546/2-mayor-answers.png') })
if (d.build || d.timber !== 2) fail('lumber was taken when the job was accepted')
await page.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(2500)
d = await dial(); console.log('3 dial again', JSON.stringify(d))
if (d.build || d.timber !== 2) fail('lumber was taken after the conversation')
if (d.choices[0]?.id !== 'handOver' || !d.choices[0]?.enabled) fail('no hand-over choice')
await page.screenshot({ path: shotPath('screenshots/q546/3-mayor-hand-over.png') })
await page.evaluate(() => window.__spike.dockRow('handOver')); await page.waitForTimeout(2500)
d = await dial(); console.log('4 handed over', JSON.stringify(d))
if (!d.build || d.timber !== 1) fail('the hand-over did not build the dock')
await page.screenshot({ path: shotPath('screenshots/q546/4-building.png') })
console.log(`errors: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(' ', e))
await browser.close()
await server.close()

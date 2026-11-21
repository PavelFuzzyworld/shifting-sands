// Firefox (and, with CHROME_PATH, Chrome) check of the UI panels (2026-11-20: seams between nine-slice pieces showed in Firefox, not Chrome). Shoots every menu: pause (Game and Sound tabs, kit theme), ship's book, world map, the intro conversation and the village dial (RPG theme), and the main menu at two device pixel ratios.
// Needs Playwright's Firefox: npx playwright install firefox
import { createServer } from 'vite'
import { chromium, firefox } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5211, host: '127.0.0.1', strictPort: true }, logLevel: 'error' })
await server.listen()
const url = `http://127.0.0.1:${server.httpServer.address().port}${server.config.base ?? '/'}?seed=1&nointro&notitle`
const talkUrl = url.replace('nointro&', '') // a new game opens on the mayor's intro conversation (the RPG panels)
for (const [name, launch] of [['firefox', () => firefox.launch()], ['chrome', () => chromium.launch({ executablePath: process.env.CHROME_PATH })]]) {
if (name === 'chrome' && !process.env.CHROME_PATH) continue
const browser = await launch()
for (const dpr of [1.25, 2]) for (const which of ['menu', 'sound', 'book', 'map', 'talk', 'dial', 'title']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: dpr })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; localStorage.clear(); sessionStorage.clear() })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('pageerror', e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.text()) })
  await page.goto(which === 'title' ? url.replace('&notitle', '&title') : which === 'talk' || which === 'dial' ? talkUrl : url)
  try { await page.waitForFunction(() => window.__spike, null, { timeout: 60000 }) } catch { await page.screenshot({ path: shotPath(`screenshots/firefox-stuck.png`) }); console.log('stuck', await page.evaluate(() => { const c = document.createElement('canvas'); return { gl2: !!c.getContext('webgl2'), title: document.title, body: document.body.innerText.slice(0, 300) } })); process.exit(1) }
  await page.waitForTimeout(4000)
  const key = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await page.waitForTimeout(700) } }
  if (which === 'menu') await key('Escape')
  else if (which === 'sound') { await key('Escape'); await key('KeyE') } // (the Sound tab: the sliders)
  else if (which === 'book') await key('KeyQ')
  else if (which === 'map') await key('KeyM')
  else if (which === 'dial') { await page.waitForTimeout(3000); await key('Backspace'); await key('Enter', 12) } // (through the intro conversation to the village dial)
  await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath(`screenshots/${name}-${which}-dpr${dpr}.png`) })
  await ctx.close()
}
await browser.close()
}
await server.close()

// Q524 screenshots: what a shot did (toast) and the fight as ONE News entry (collapsed / opened). Writes screenshots/q524/*.png.
// Run: CHROME_PATH=<chrome-headless-shell> node tools/q524-shots.mjs
import { mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

mkdirSync('screenshots/q524', { recursive: true })
const server = await createServer({ server: { port: 5524 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
for (const [name, query, viewport] of [['desktop', 'scene=battle&seed=1', { width: 1280, height: 720 }], ['touch', 'scene=battle&seed=1&touch', { width: 800, height: 330 }]]) {
  const ctx = await browser.newContext({ viewport })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { localStorage.clear() } catch {} })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
  await page.goto(`${base}?${query}`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 60000 })
  await page.waitForTimeout(4800)
  await page.keyboard.down('Enter'); await page.waitForFunction(() => { const f = window.__spike.fight(); return !f || !f.aim }, null, { timeout: 120000 }); await page.evaluate(() => { window.__spike.endShowNow(); if (window.__spike.fight()?.mode !== 'outcome') window.__spike.closeAimNow() }); await page.keyboard.up('Enter') // (Q585: the action is shown first, the panel comes back after it: finish the show, close the panel)
  await page.evaluate(() => window.__spike.fightAdvance(1.5)) // (the ball lands: its toast)
  await page.waitForTimeout(900)
  await page.screenshot({ path: shotPath(`screenshots/q524/${name}-toast.png`) })
  await page.evaluate(() => window.__spike.fightAdvance(40)) // (the rest of the fight: volleys, patches, braces)
  await page.waitForTimeout(500)
  const info = await page.evaluate(() => { const s = window.__spike; s.openQuests(); s.setBookTab(0); return s.quests() })
  console.log(name, 'tabs', JSON.stringify(info.tabs), 'events', info.events)
  const news = info.tabs.indexOf('news')
  await page.evaluate((n) => window.__spike.setBookTab(n), news)
  await page.waitForTimeout(600)
  const q = await page.evaluate(() => window.__spike.quests())
  console.log(name, 'rows', JSON.stringify(q.rows.map((r) => r.label)))
  await page.screenshot({ path: shotPath(`screenshots/q524/${name}-news-collapsed.png`) })
  const gi = q.rows.findIndex((r) => r.label.startsWith('+ Fight'))
  if (gi >= 0) { await page.evaluate((i) => window.__spike.chooseQuestRow(i), gi); await page.waitForTimeout(600); await page.screenshot({ path: shotPath(`screenshots/q524/${name}-news-opened.png`) }); console.log(name, 'opened', JSON.stringify((await page.evaluate(() => window.__spike.quests())).rows.map((r) => r.label))) }
  await ctx.close()
}
console.log(errors.length ? errors.join('\n') : 'no errors')
await browser.close(); await server.close()

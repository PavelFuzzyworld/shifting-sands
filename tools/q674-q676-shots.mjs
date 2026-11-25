// Q674 (the retake choice in the spyglass) and Q676 (the roll limit, Delete this photo): screenshots/<date>-q674-*.png, -q676-*.png, desktop 1280x720 (real keys) and a phone 844x390 @2x (taps).
// Run: CHROME_PATH=<chrome-headless-shell> nice -n 15 node tools/q674-q676-shots.mjs
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { shotPath } from './shotPath.mjs'

const server = await createServer({ server: { port: 5208 }, logLevel: 'error' })
await server.listen()
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist'] })
const errors = [], out = {}
process.on('exit', () => console.log(JSON.stringify(out)))
const sp = (page, f, ...a) => page.evaluate(f, ...a)

for (const [label, phone] of [['desktop', false], ['phone', true]]) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } })
  await ctx.addInitScript(() => { navigator.getGamepads = () => []; try { if (!sessionStorage.getItem('fresh')) { sessionStorage.setItem('fresh', '1'); localStorage.clear(); indexedDB.deleteDatabase('shifting-sands-photos') } } catch { /* fresh */ } })
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${base}?x=1&vessel=sailboat`)
  await page.waitForFunction(() => window.__spike, null, { timeout: 90000 })
  await sp(page, () => { window.__spike.setTime(200); window.__spike.exploreAll(3000); window.__spike.advance(1) })
  const g0 = (await sp(page, () => window.__spike.pets())).groups[0]
  await sp(page, (g) => { const s = window.__spike.sim(), a = Math.atan2(s.x - g.x, s.z - g.z), x = g.x + Math.sin(a) * 60, z = g.z + Math.cos(a) * 60; window.__spike.teleport(x, z, Math.atan2(-(g.x - x), -(g.z - z))); window.__spike.advance(2) }, g0)
  await page.waitForTimeout(1500)
  const cdp = phone ? await ctx.newCDPSession(page) : undefined
  const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await page.waitForTimeout(150); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) } // (a real finger is down for a few frames)
  await sp(page, () => window.__spike.setHaroldStage(1))
  const open = async () => { if (phone) await sp(page, () => window.__spike.openGlassNow()); else await page.keyboard.press('KeyY'); await page.waitForTimeout(900) }
  const aimChubs = async () => { await sp(page, () => window.__spike.glassZoomTo(4)); await sp(page, () => { const c = window.__spike.glass().cands.find((c) => c.key === 'chubs'); if (c) window.__spike.aimGlassAt(c.x, c.y, c.z) }); await page.waitForTimeout(900) }
  const shutter = async () => { if (phone) await sp(page, () => window.__spike.takeGlassPhotoNow()); else await page.keyboard.press('KeyF') }
  await open(); await aimChubs()
  await shutter(); await page.waitForTimeout(3000) // the first photo of Chubs: stored straight away, no choice
  out[`${label}FirstChoice`] = await sp(page, () => window.__spike.retake())
  out[`${label}FirstShelf`] = await sp(page, () => window.__spike.shelfCache())
  // a little to one side, so the second shot differs from the first
  await sp(page, () => { const g = window.__spike.glass(), c = g.cands.find((c) => c.key === 'chubs'); window.__spike.glassZoomTo(4); if (c) window.__spike.aimGlassAt(c.x + 0.5, c.y + 0.3, c.z) }); await page.waitForTimeout(900)
  out[`${label}GlassBefore2`] = await sp(page, () => { const g = window.__spike.glass(); return { zoom: g.zoom, fov: g.fov, focus: g.focus, lines: g.lines, yaw: g.yaw, pitch: g.pitch } })
  await shutter(); await page.waitForTimeout(2500)
  out[`${label}Retake`] = await sp(page, () => window.__spike.retake())
  await page.screenshot({ path: shotPath(`screenshots/q674-retake-${label}.png`) })
  // the buttons: Right moves to 'Keep the old one' (Q713) (a real key / a tap on the row), the world still stands
  if (!phone) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400); out.desktopFocusAfterDown = (await sp(page, () => window.__spike.retake())).focus; await page.screenshot({ path: shotPath('screenshots/q674-retake-desktop-old-focused.png') }) }
  // Circle / Esc = keep the old one: the panel goes, the glass stays
  if (!phone) { await page.keyboard.press('Escape'); await page.waitForTimeout(500) } else { const r = await sp(page, async () => { const { touchLayout } = await import('/src/input/touch.ts'); const c = document.querySelector('canvas'); const k = c.width / c.clientWidth; const l = touchLayout(c.width, c.height, { top: 0, right: 0, bottom: 0, left: 0 }, k); const g = l.glassBack; return { x: (g.x + g.w / 2) / k, y: (g.y + g.h / 2) / k } }); await tap(r.x, r.y); await page.waitForTimeout(500) }
  out[`${label}AfterBack`] = { retake: await sp(page, () => window.__spike.retake()), glassOn: (await sp(page, () => window.__spike.glass())).on }
  const st1 = await sp(page, () => window.__spike.photos()); out[`${label}OrdersAfterKeepOld`] = st1.stored.map((r) => `${r.key}:${r.order}`)
  // again, and choose 'Keep the new one' by Enter / a tap on the first row
  await shutter(); await page.waitForTimeout(2500)
  if (!phone) { await page.keyboard.press('Enter'); await page.waitForTimeout(500) } else { const box = await sp(page, () => window.__spike.retakeButtons?.()); if (box) await tap(box.new.x, box.new.y); else await sp(page, () => window.__spike.chooseRetake(true)); await page.waitForTimeout(500) }
  out[`${label}AfterNew`] = { retake: await sp(page, () => window.__spike.retake()), glassOn: (await sp(page, () => window.__spike.glass())).on }
  await page.waitForTimeout(1500)
  const st2 = await sp(page, () => window.__spike.photos()); out[`${label}OrdersAfterKeepNew`] = st2.stored.map((r) => `${r.key}:${r.order}`)
  // Q676: a full roll refuses the free photo: no flash, a notice
  out[`${label}Filled`] = await sp(page, () => window.__spike.fillRoll(30))
  await sp(page, () => { const g = window.__spike.glass(), e = g.eye, R = 100; window.__spike.glassZoomTo(2); window.__spike.aimGlassAt(e.x + Math.sin(g.heading) * R, e.y - 12, e.z + Math.cos(g.heading) * R) }); await page.waitForTimeout(900)
  await shutter(); await page.waitForTimeout(500)
  out[`${label}FullRoll`] = { flash: (await sp(page, () => window.__spike.photo())).flash, shelf: await sp(page, () => window.__spike.shelfCache().rolls) }
  await page.screenshot({ path: shotPath(`screenshots/q676-roll-full-${label}.png`) })
  // the Logbook: Photos tab, an opened photo with the Delete row
  if (!phone) await page.keyboard.press('Escape'); else await sp(page, () => window.__spike.closeGlassNow())
  await page.waitForTimeout(500)
  await sp(page, () => { window.__spike.openQuests(); const s = window.__spike; s.setBookTab(s.quests().tabs.indexOf('photos')) }); await page.waitForTimeout(2500)
  await page.screenshot({ path: shotPath(`screenshots/q676-photos-list-${label}.png`) })
  await sp(page, () => window.__spike.chooseQuestRow(30)); await page.waitForTimeout(1500) // (the oldest row: the real photo of Chubs; the newer ones are tiny test blobs)
  await page.screenshot({ path: shotPath(`screenshots/q676-photo-delete-${label}.png`) })
  // move to Delete, hold it
  const before = (await sp(page, () => window.__spike.photos())).shelf.keys
  if (!phone) {
    const tabBefore = (await sp(page, () => window.__spike.quests())).page
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300) // (Pavel 2026-11-25: Right reaches Delete beside Back; it switched the tab before)
    out.focusOnDelete = await sp(page, () => window.__spike.photosFocus())
    out.tabAfterRight = `${tabBefore} -> ${(await sp(page, () => window.__spike.quests())).page}`
    await page.keyboard.down('Enter'); await page.waitForTimeout(500); await page.screenshot({ path: shotPath('screenshots/q676-photo-delete-holding-desktop.png') }); await page.waitForTimeout(1200); await page.keyboard.up('Enter')
  } else {
    const b = await sp(page, () => window.__spike.photoButtons?.()); if (b) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.delete.x, y: b.delete.y }] }); await page.waitForTimeout(500); await page.screenshot({ path: shotPath('screenshots/q676-photo-delete-holding-phone.png') }); await page.waitForTimeout(1200); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
  }
  await page.waitForTimeout(800)
  const ph = await sp(page, () => window.__spike.photos()); out[`${label}Deleted`] = { before: before.length, after: ph.shelf.keys.length, stored: ph.stored.length, view: ph.view, focus: await sp(page, () => window.__spike.photosFocus()), cache: await sp(page, () => window.__spike.shelfCache().rolls) }
  await page.screenshot({ path: shotPath(`screenshots/q676-photos-after-delete-${label}.png`) })
  await ctx.close()
}
console.log(JSON.stringify({ ...out, errors }, null, 1))
await browser.close(); await server.close()

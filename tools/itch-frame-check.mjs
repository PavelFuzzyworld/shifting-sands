// Q390: the itch.io iframe test, locally. itch plays an HTML5 game in an <iframe> on ANOTHER origin (html-classic.itch.zone) with a permissions list; this tool
// serves dist-itch/ (npm run build:itch) on one origin (127.0.0.1:5891) inside a page on another (localhost:5890) with itch's iframe attributes, and checks in
// Chromium, Firefox and WebKit: the game boots with no errors; fullscreen and the gamepad API are allowed in the frame; audio starts after a click (with the
// browser's user-gesture rule on); the saves survive a reload; how much localStorage the game uses (itch's HTML games share ONE origin and its ~5 MB quota);
// and that the game still boots when the browser blocks the frame's storage (third-party storage blocked: Safari, Firefox strict, Chrome with 3rd-party cookies off).
// What it cannot check: a real DualSense (input + rumble) and itch's own page; that is Pavel's part (marketing/itch/itchio.md section 8).
// Run: npm run build:itch && nice -n 15 node tools/itch-frame-check.mjs [chromium|firefox|webkit ...]   (CHROME_PATH=<chrome-headless-shell> for Chromium)
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'

const DIST = 'dist-itch', GAME = 5891, HOST = 5890
if (!existsSync(join(DIST, 'index.html'))) throw new Error(`${DIST}/index.html missing: run npm run build:itch first`)
// itch's iframe (2026: the embed list includes gamepad and fullscreen; html-classic.itch.zone is the game's origin)
const ALLOW = 'autoplay; fullscreen *; geolocation; microphone; camera; midi; monetization; xr-spatial-tracking; gamepad; gyroscope; accelerometer; xr; cross-origin-isolated; web-share'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mid': 'audio/midi', '.sf3': 'application/octet-stream', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.txt': 'text/plain' }
const game = createServer((req, res) => {
  let p; try { p = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, '') } catch { res.writeHead(400); res.end(); return }
  const f = join(DIST, p === '/' ? 'index.html' : p)
  if (!f.startsWith(DIST + sep) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f))
}).listen(GAME, '127.0.0.1')
const host = createServer((req, res) => {
  const allow = (req.url ?? '').includes('nopad') ? ALLOW.replace(' gamepad;', '') : ALLOW
  res.writeHead(200, { 'content-type': 'text/html' })
  res.end(`<!doctype html><meta charset="utf-8"><title>itch frame test</title><body style="margin:0;background:#222"><iframe id="g" src="http://127.0.0.1:${GAME}/index.html" width="1280" height="720" frameborder="0" allowfullscreen="true" allow="${allow}" scrolling="no"></iframe></body>`)
}).listen(HOST, 'localhost')

// In every frame: count audio contexts and errors; with `block`, the GAME frame's storage throws as a browser does when third-party storage is blocked.
const probe = (block) => {
  window.__errs = []; addEventListener('error', (e) => window.__errs.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__errs.push(`rejection: ${e.reason}`))
  const AC = window.AudioContext; if (AC) { window.__ctxs = []; window.AudioContext = function (...a) { const c = new AC(...a); window.__ctxs.push(c); return c }; window.AudioContext.prototype = AC.prototype }
  if (block && location.port === '5891') for (const k of ['localStorage', 'sessionStorage', 'indexedDB']) Object.defineProperty(window, k, { get() { throw new DOMException(`The operation is insecure (${k} blocked).`, 'SecurityError') }, configurable: true })
}
const engines = { chromium, firefox, webkit }, want = process.argv.slice(2).filter((a) => engines[a]), list = want.length ? want : Object.keys(engines)
const results = {}
mkdirSync('screenshots/itch', { recursive: true })
const frameOf = async (page) => { for (let i = 0; i < 100; i++) { const f = page.frames().find((x) => x.url().includes(`:${GAME}/`)); if (f) return f; await page.waitForTimeout(100) } throw new Error('no game frame') }
const booted = async (f) => { await f.waitForFunction(() => window.__spike && window.__spike.title, null, { timeout: 240000, polling: 500 }) }
for (const name of list) {
  const r = (results[name] = {})
  let browser
  try {
    const opts = name === 'chromium' ? { executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] } : {}
    browser = await engines[name].launch(opts)
    // 1. boot, permissions, audio, saves
    {
      const ctx = await browser.newContext({ viewport: { width: 1320, height: 760 } }); await ctx.addInitScript(probe, false)
      const page = await ctx.newPage(), logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()) })
      const t0 = Date.now(); await page.goto(`http://localhost:${HOST}/`); const f = await frameOf(page); await booted(f); r.bootSeconds = Math.round((Date.now() - t0) / 100) / 10
      r.inFrame = await f.evaluate(() => window.top !== window.self)
      r.fullscreenEnabled = await f.evaluate(() => !!document.fullscreenEnabled)
      r.gamepadApi = await f.evaluate(() => { try { navigator.getGamepads(); return 'allowed' } catch (e) { return `blocked: ${e.name}` } })
      r.audioBeforeClick = await f.evaluate(() => (window.__ctxs ?? []).map((c) => c.state).join(',') || 'none yet')
      await page.mouse.click(640, 360); await page.waitForTimeout(1500)
      r.audioAfterClick = await f.evaluate(() => (window.__ctxs ?? []).map((c) => c.state).join(',') || 'none')
      r.fullscreenRequest = await f.evaluate(async () => { try { await document.documentElement.requestFullscreen(); const ok = !!document.fullscreenElement; await document.exitFullscreen().catch(() => {}); return ok ? 'works' : 'no element' } catch (e) { return `refused: ${e.name}` } }).catch((e) => `error ${e.message}`)
      // start a new game from the main menu (Enter on the default row; a fresh profile starts on New game), let it save, reload, see the saves come back
      await page.keyboard.press('Enter'); await page.waitForTimeout(5000)
      for (let i = 0; i < 8 && await f.evaluate(() => window.__spike.talk() !== null); i++) { await f.evaluate(() => window.__spike.endTalk()); await page.waitForTimeout(400) }
      await f.evaluate(() => window.__spike.earnCoins(77, 'loot')); const coins = await f.evaluate(() => window.__spike.purse().coins ?? window.__spike.purse()); await page.waitForTimeout(4000)
      const keys = () => f.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k).length } return o })
      const before = await keys(); r.savedKeys = Object.keys(before).length; r.savedBytes = Object.values(before).reduce((a, b) => a + b, 0) + Object.keys(before).reduce((a, k) => a + k.length, 0)
      r.keyPrefixes = [...new Set(Object.keys(before).map((k) => k.split(/[:.]/)[0]))].join(', ')
      const firstErrs = await f.evaluate(() => window.__errs)
      await page.reload(); const f2 = await frameOf(page); await booted(f2)
      const after = await f2.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k).length } return o })
      r.savesSurviveReload = Object.keys(before).length > 0 && Object.keys(before).every((k) => k in after)
      const coins2 = await f2.evaluate(() => window.__spike.purse().coins ?? window.__spike.purse()); r.coinsSurviveReload = `${JSON.stringify(coins)} -> ${JSON.stringify(coins2)}`
      r.titleAfterReload = await f2.evaluate(() => { const t = window.__spike.title(); return `${t.up ? 'menu up' : 'no menu'}; returning=${t.returning}` })
      r.errors = [...firstErrs, ...(await f2.evaluate(() => window.__errs)), ...logs.filter((l) => !/favicon/.test(l))].slice(0, 6)
      await page.screenshot({ path: `screenshots/itch/${new Date().toISOString().slice(0, 10)}-${name}-frame.png` })
      await ctx.close()
    }
    // 2. blocked storage
    {
      const ctx = await browser.newContext({ viewport: { width: 1320, height: 760 } }); await ctx.addInitScript(probe, true)
      const page = await ctx.newPage(), logs = []; page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) logs.push(m.text()) }); await page.goto(`http://localhost:${HOST}/`); const f = await frameOf(page)
      r.storageReallyBlocked = await f.evaluate(() => { try { void localStorage.length; return false } catch (e) { return e.name === 'SecurityError' } })
      r.blockedStorage = await booted(f).then(async () => { await page.mouse.click(640, 360); await page.keyboard.press('Enter'); await page.waitForTimeout(6000); const e = [...(await f.evaluate(() => window.__errs)), ...logs]; return e.length ? `boots, errors: ${e.slice(0, 3).join(' | ')}` : 'boots, no errors' }, (e) => `DOES NOT BOOT (${e.message.split('\n')[0]})`)
      if (r.blockedStorage.startsWith('DOES NOT')) r.blockedErrors = await f.evaluate(() => window.__errs.slice(0, 4)).catch(() => [])
      await ctx.close()
    }
    // 3. an embed without the gamepad permission (some other site's iframe): does the game survive?
    if (name !== 'webkit') {
      const ctx = await browser.newContext({ viewport: { width: 1320, height: 760 } }); await ctx.addInitScript(probe, false)
      const page = await ctx.newPage(); await page.goto(`http://localhost:${HOST}/?nopad`); const f = await frameOf(page)
      r.noGamepadPermission = await booted(f).then(async () => { const api = await f.evaluate(() => { try { navigator.getGamepads(); return 'API allowed' } catch (e) { return `API ${e.name}` } }); await page.waitForTimeout(3000); const e = await f.evaluate(() => window.__errs); return `${api}; ${e.length ? `errors: ${e.slice(0, 2).join(' | ')} (x${e.length})` : 'no errors'}` }, (e) => `DOES NOT BOOT (${e.message.split('\n')[0]})`)
      await ctx.close()
    }
  } catch (e) { r.failed = e.message.split('\n')[0] }
  await browser?.close()
  r.verdict = !r.failed && r.inFrame && r.fullscreenEnabled && r.fullscreenRequest === 'works' && r.gamepadApi === 'allowed' && /running/.test(r.audioAfterClick ?? '') && r.coinsSurviveReload === '77 -> 77' && !(r.errors ?? ['x']).length && r.storageReallyBlocked && r.blockedStorage === 'boots, no errors' ? 'PASS' : 'FAIL'
  console.log(name, JSON.stringify(r, null, 1))
}
const failed = Object.entries(results).filter(([, r]) => r.verdict !== 'PASS').map(([n]) => n)
console.log(failed.length ? `FAIL: ${failed.join(', ')}` : `PASS: ${Object.keys(results).join(', ')}`)
process.exitCode = failed.length ? 1 : 0
game.close(); host.close()

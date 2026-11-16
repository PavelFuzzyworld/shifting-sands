// Bakes the speaker portraits (Q327): for every town character model (the ten civilians and the dock worker, the models the village agents use) an ANIMATED atlas
// public/assets/portraits/<model>.png: the Kenney clips `idle` (a seamless loop), `emote-yes` (a nod) and `emote-no` (a head shake) sampled frame by frame, from the front,
// three-quarter length, soft key + fill light, on a flat backdrop. The layout is src/sim/portraitAtlas.ts (PORTRAIT: frame size, columns, frames per clip), which this tool imports.
// Renders tools/portrait-studio.html (a small LittleJS 3D page, dev server only) in headless Chrome; the atlas is composed in a page canvas and written as an indexed PNG (tools/png8.mjs: median cut to 256 colours, no image library needed)
// so the PNGs stay small. The portraits are renders of the CC0 Kenney Mini Characters (docs/art-provenance.md).
// Run: CHROME_PATH=$(ls -d ~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell | head -1) node tools/bake-portraits.mjs [model-name ...]
// Env: PORTRAIT_QUERY="&dist=1.6&ty=0.42" (studio overrides: yaw pitch dist fov ty), PORTRAIT_OUT=<dir> (default public/assets/portraits), PORTRAIT_SHEET=<png> (a contact sheet of every model's first idle frame).
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { encodePng8 } from './png8.mjs'

const out = process.env.PORTRAIT_OUT ?? 'public/assets/portraits'
mkdirSync(out, { recursive: true })
const all = readdirSync('public/assets/models/chars').filter((f) => /^character-(male|female|worker)/.test(f) && f.endsWith('.glb')).map((f) => f.replace('.glb', '')).sort()
const names = process.argv.slice(2).length ? process.argv.slice(2) : all
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const { PORTRAIT, PORTRAIT_FRAMES, PORTRAIT_H, PORTRAIT_W, frameRect } = await server.ssrLoadModule('/src/sim/portraitAtlas.ts') // the layout table is TypeScript: load it through vite
const base = `http://localhost:${server.httpServer.address().port}${server.config.base ?? '/'}`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
const composer = await browser.newPage()
await composer.setContent('<canvas id="c"></canvas>')
const firsts = []
for (const n of names) {
  const page = await browser.newPage({ viewport: { width: PORTRAIT.frameW, height: PORTRAIT.frameH } })
  page.on('pageerror', (e) => errors.push(`${n}: ${e.message}`))
  await page.goto(`${base}tools/portrait-studio.html?model=chars/${n}&w=${PORTRAIT.frameW}&h=${PORTRAIT.frameH}${process.env.PORTRAIT_QUERY ?? ''}`)
  await page.waitForFunction(() => window.__ready, null, { timeout: 30000 })
  const shots = new Array(PORTRAIT_FRAMES)
  for (const clip of Object.values(PORTRAIT.clips)) {
    const dur = await page.evaluate((c) => window.__dur(c), clip.source)
    if (!dur) errors.push(`${n}: no clip ${clip.source}`)
    for (let i = 0; i < clip.count; i++) {
      // a loop samples count equal steps (the last frame leads back to the first); a one-shot runs from its first pose to its last
      const t = clip.loop ? (i / clip.count) * dur : (i / (clip.count - 1)) * dur * 0.999
      await page.evaluate(([c, tt]) => window.__pose(c, tt), [clip.source, t])
      await page.waitForTimeout(120)
      shots[clip.start + i] = (await page.screenshot()).toString('base64')
    }
  }
  await page.close()
  const rgba = await composer.evaluate(async ({ shots, W, H, fw, fh, rects }) => {
    const c = document.getElementById('c'); c.width = W; c.height = H
    const g = c.getContext('2d', { willReadFrequently: true })
    for (let i = 0; i < shots.length; i++) {
      const img = new Image(); img.src = `data:image/png;base64,${shots[i]}`; await img.decode()
      g.drawImage(img, rects[i].x, rects[i].y, fw, fh)
    }
    const px = g.getImageData(0, 0, W, H).data, parts = []
    for (let i = 0; i < px.length; i += 30000) parts.push(String.fromCharCode(...px.subarray(i, i + 30000)))
    return btoa(parts.join(''))
  }, { shots, W: PORTRAIT_W, H: PORTRAIT_H, fw: PORTRAIT.frameW, fh: PORTRAIT.frameH, rects: shots.map((_, i) => frameRect(i)) })
  writeFileSync(`${out}/${n}.png`, encodePng8(Buffer.from(rgba, 'base64'), PORTRAIT_W, PORTRAIT_H))
  firsts.push(shots[0], shots[13], shots[21])
}
if (process.env.PORTRAIT_SHEET) { // a contact sheet: per model the first idle frame, a mid-nod frame and a mid-shake frame
  const imgs = firsts.map((b) => `<img src="data:image/png;base64,${b}" style="width:${PORTRAIT.frameW}px;margin:1px">`).join('')
  await composer.setViewportSize({ width: 6 * (PORTRAIT.frameW + 2), height: Math.ceil(firsts.length / 6) * (PORTRAIT.frameH + 2) })
  await composer.setContent(`<body style="margin:0;background:#222">${imgs}</body>`)
  await composer.screenshot({ path: process.env.PORTRAIT_SHEET })
}
console.log('bake-portraits', names.length, 'models', errors.length ? `ERRORS: ${errors.join('; ')}` : 'ok')
await browser.close()
await server.close()

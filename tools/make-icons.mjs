// Writes the app icons (public/icon-192.png, public/icon-512.png): a sand-coloured square with the Kenney pennant icon (board-game icons flag_triangle, CC0,
// public/assets/ui-icons/flag_triangle.png) in white on it (Q433: no code-drawn artwork; a placeholder until Pavel picks the real icon).
// Composed in headless Chromium (a canvas), so no image library is needed. Run: node tools/make-icons.mjs  (CHROME_PATH=<chrome-headless-shell> picks the browser)
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const ICON = new URL('../public/assets/ui-icons/flag_triangle.png', import.meta.url)
const SAND = '#c8863a'
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage()
const src = `data:image/png;base64,${readFileSync(ICON).toString('base64')}`
for (const size of [192, 512]) {
  const b64 = await page.evaluate(async ([src, size, sand]) => {
    const img = new Image(); img.src = src; await img.decode()
    const cv = document.createElement('canvas'); cv.width = size; cv.height = size
    const c = cv.getContext('2d')
    c.fillStyle = sand; c.fillRect(0, 0, size, size)
    const s = size * 0.66
    c.drawImage(img, (size - s) / 2, (size - s) / 2, s, s)
    return cv.toDataURL('image/png').split(',')[1]
  }, [src, size, SAND])
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), Buffer.from(b64, 'base64'))
}
await browser.close()
console.log('icons written')

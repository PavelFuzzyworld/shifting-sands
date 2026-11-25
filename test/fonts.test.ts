// Q682: the body font (Fraunces), the title font (Special Elite) and the width cache that must not reuse widths across fonts.
import { existsSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

// A fake canvas context: a letter is as wide as the font's size, times 0.5 in Special Elite and 0.6 in anything else, so a wrong cache hit shows.
vi.mock('littlejsengine', async (orig) => {
  const real = await orig<typeof import('littlejsengine')>()
  const ctx = { font: '', measureText(t: string) { const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)![1]!), k = this.font.includes('Special Elite') ? 0.5 : 0.6; return { width: t.length * px * k } } }
  return { ...real, mainContext: ctx }
})
const { BODY_FONT_FILES, BODY_WEIGHT, BOLD_WEIGHT, FONT_RETRY_MS, TITLE_FONT_FILES, titleFont, uiFont } = await import('../src/ui/fonts.ts')
const { measure, measureTitle } = await import('../src/ui/kit.ts')
const { ABOUT_SECTIONS, ABOUT_TEXT } = await import('../src/content/about.ts')

describe('fonts (Q682)', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('uiFont() is Fraunces with a serif fallback; titleFont() is Special Elite, then the body font', () => {
    expect(uiFont().startsWith('"Fraunces", ')).toBe(true)
    expect(uiFont()).toMatch(/serif$/)
    expect(titleFont().startsWith('"Special Elite", ')).toBe(true)
    expect(titleFont()).toContain(uiFont())
    expect(uiFont()).not.toContain('Special Elite')
    expect(uiFont()).not.toMatch(/system-ui|Kenney Pixel/)
  })

  it('the body weights are a medium and a bold on Fraunces\' 100-900 axis', () => {
    expect(BODY_WEIGHT).toBeGreaterThan(400)
    expect(BOLD_WEIGHT).toBeGreaterThan(BODY_WEIGHT)
    expect(BOLD_WEIGHT).toBeLessThanOrEqual(900)
  })

  it('every shipped font file and its licence exist; Kenney Pixel is gone', () => {
    for (const f of [...TITLE_FONT_FILES, ...BODY_FONT_FILES]) expect(existsSync(`public/assets/fonts/${f.file}`), f.file).toBe(true)
    expect(readFileSync('public/assets/licenses/special-elite.txt', 'utf8')).toContain('Apache License')
    expect(readFileSync('public/assets/licenses/special-elite.txt', 'utf8')).toContain('Astigmatic')
    expect(readFileSync('public/assets/licenses/fraunces.txt', 'utf8')).toContain('SIL OPEN FONT LICENSE')
    expect(readFileSync('public/assets/licenses/fraunces.txt', 'utf8')).toContain('Fraunces Project Authors')
    expect(existsSync('public/assets/fonts/kenney-pixel.ttf')).toBe(false)
  })

  it('every About credit is shown in exactly one About section, and both fonts are credited there', () => {
    const shown = ABOUT_SECTIONS.flatMap((sec) => sec.lines)
    for (const c of ABOUT_TEXT.credits) expect(shown.filter((l) => l === c), c.slice(0, 40)).toHaveLength(1)
    const fonts = ABOUT_SECTIONS.find((sec) => sec.title.endsWith(': fonts'))
    expect(fonts?.lines.join(' ')).toMatch(/Fraunces.*Fraunces Project Authors.*Open Font License/)
    expect(fonts?.lines.join(' ')).toMatch(/Special Elite.*Astigmatic.*Apache/)
    expect(shown.join(' ')).toContain('Debussy') // (the music credits did not move)
    expect(shown.join(' ')).toContain('Gottschalk')
  })

  it('the provenance and README credit both fonts', () => {
    for (const f of ['docs/art-provenance.md', 'README.md']) {
      const t = readFileSync(f, 'utf8')
      expect(t, f).toContain('Special Elite')
      expect(t, f).toContain('Fraunces')
    }
  })

  it('measure() keys on the font: the same text and size in another font has another width', () => {
    const ui = measure('abcd', 20), title = measure('abcd', 20, titleFont())
    expect(ui).toBeCloseTo(4 * 20 * 0.6, 5)
    expect(title).toBeCloseTo(4 * 20 * 0.5, 5)
    expect(measureTitle('abcd', 20)).toBe(title)
    expect(measure('abcd', 20)).toBe(ui) // (back to the first: still its own width)
    expect(measure('abcd', 20, uiFont())).toBe(ui)
  })

  it('measure() measures again after a font finishes loading (the epoch changes)', async () => {
    const real = (await import('littlejsengine')).mainContext as unknown as { font: string; measureText: (t: string) => { width: number } }
    let calls = 0
    const was = real.measureText
    real.measureText = function (this: typeof real, t: string) { calls++; return was.call(this, t) }
    try {
      measure('epoch test', 17)
      const before = calls
      measure('epoch test', 17)
      expect(calls).toBe(before) // (cached)
      await loadWith({ ok: true }) // a font arrives: the epoch goes up
      measure('epoch test', 17)
      expect(calls).toBeGreaterThan(before) // (measured again, in the new font)
    } finally { real.measureText = was }
  })

  it('measure() with a style (bold) is its own cache key', () => {
    expect(measure('abc', 20, undefined, 'bold')).toBeCloseTo(3 * 20 * 0.6, 5)
    expect(measure('abc', 20)).toBeCloseTo(3 * 20 * 0.6, 5)
  })

  describe('loadFonts() with a stubbed FontFace, fetch and document.fonts', () => {
    it('fetches each file once from `${base}assets/fonts/`, builds the Fraunces faces (upright and italic) at 500 and 700 and Special Elite at 400 from that buffer; the epoch rises per loaded face', async () => {
      const r = await loadWith({ ok: true, base: '/shifting-sands/' })
      const files = [...TITLE_FONT_FILES, ...BODY_FONT_FILES].map((f) => `/shifting-sands/assets/fonts/${f.file}`).sort()
      expect([...r.fetched].sort()).toEqual(files) // (one fetch per file, not per weight)
      expect(r.faces.filter((f) => f.family === 'Fraunces').map((f) => f.weight).sort()).toEqual(['500', '500', '500', '500', '700', '700', '700', '700'])
      expect(r.faces.filter((f) => f.family === 'Fraunces' && f.style === 'italic')).toHaveLength(4) // (the italic: 500 and 700, latin and latin-ext)
      expect(r.fetched).toContain('/shifting-sands/assets/fonts/fraunces-latin-opsz-italic.woff2')
      expect(r.faces.filter((f) => f.family === 'Special Elite').map((f) => f.weight)).toEqual(['400', '400'])
      expect(r.faces.every((f) => f.src instanceof ArrayBuffer)).toBe(true)
      expect(r.added).toBe(10)
      expect(r.epochAfter - r.epochBefore).toBe(10)
      expect(BODY_WEIGHT).toBe(500); expect(BOLD_WEIGHT).toBe(700)
    })

    it('a rejected load is swallowed, the epoch does not move, and it is retried once after a few seconds', async () => {
      vi.useFakeTimers()
      try {
        const r = await loadWith({ ok: false, fake: true })
        expect(r.epochAfter).toBe(r.epochBefore)
        expect(r.added).toBe(0)
        expect(r.fetched.length).toBe(TITLE_FONT_FILES.length + BODY_FONT_FILES.length)
        await vi.advanceTimersByTimeAsync(FONT_RETRY_MS + 100)
        expect(r.fetched.length).toBe(2 * (TITLE_FONT_FILES.length + BODY_FONT_FILES.length)) // (one retry each)
        await vi.advanceTimersByTimeAsync(10 * FONT_RETRY_MS)
        expect(r.fetched.length).toBe(2 * (TITLE_FONT_FILES.length + BODY_FONT_FILES.length)) // (and no more)
        expect(r.epochAfter).toBe(r.epochBefore)
      } finally { vi.useRealTimers() }
    })
  })
})

/** Runs loadFonts() on a fresh copy of the module with FontFace, fetch and document stubbed, and reports what it did. */
async function loadWith(o: { ok: boolean; base?: string; fake?: boolean }): Promise<{ fetched: string[]; faces: { family: string; weight: string; style: string; src: unknown }[]; added: number; epochBefore: number; epochAfter: number }> {
  const fetched: string[] = [], faces: { family: string; weight: string; style: string; src: unknown }[] = []
  let added = 0
  class FakeFace {
    constructor(public family: string, public src: unknown, d: { weight: string; style: string }) { this.weight = d.weight; this.style = d.style; faces.push(this) }
    weight: string
    style: string
    load(): Promise<void> { return Promise.resolve() }
  }
  vi.stubGlobal('FontFace', FakeFace)
  vi.stubGlobal('document', { fonts: { add: () => { added++ } } })
  vi.stubGlobal('fetch', (u: string) => { fetched.push(u); return Promise.resolve(o.ok ? { ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) } : { ok: false, status: 404, arrayBuffer: () => Promise.reject(new Error('no')) }) })
  try {
    const m = await import('../src/ui/fonts.ts') // (the shared copy: its `started` flag may already be set, so reset the module registry for a fresh one)
    const fresh = o.fake || o.base !== undefined ? await freshFonts() : m
    const epochBefore = fresh.fontEpoch()
    fresh.loadFonts(o.base ?? '/')
    for (let i = 0; i < 40; i++) await Promise.resolve()
    await new Promise<void>((r) => { if (vi.isFakeTimers()) r(); else setTimeout(r, 20) })
    return { fetched, faces, added, epochBefore, epochAfter: fresh.fontEpoch() }
  } finally { /* (the stubs stay until the test is over: a retry runs later; afterEach clears them) */ }
}
async function freshFonts(): Promise<typeof import('../src/ui/fonts.ts')> {
  vi.resetModules()
  return import('../src/ui/fonts.ts')
}

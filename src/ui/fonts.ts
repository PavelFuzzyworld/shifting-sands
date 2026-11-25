// The game's two fonts (Q682, Pavel 2026-11-24).
// BODY (uiFont): FRAUNCES, a soft old-style serif (Copyright 2020 The Fraunces Project Authors, SIL Open Font License 1.1, the variable "opsz + wght" builds, upright and italic, from the
// @fontsource-variable/fraunces 5.3.0 package, shipped as public/assets/fonts/fraunces-*.woff2 with its licence in public/assets/licenses/fraunces.txt) for ALL in-game text:
// menus, rows, notes, the Logbook and its tabs, the map and legend, the HUD, toasts, hints, dialogue, captions, the minimap, the spyglass, touch buttons, the loading screen.
// History: Kenney Future (Q296, capitals only) until 2026-11-16, then the device's own UI font (Pavel: "the all-caps menus are hard to read"), then Kenney Pixel for the
// Logbook and the map for a few hours (tried and dropped), now Fraunces everywhere.
// TITLES (titleFont): Special Elite (a typewriter face by Brian J. Bonislawsky / Astigmatic, Apache-2.0, from Fontsource / Google Fonts, public/assets/fonts/special-elite-*.woff2,
// licence in public/assets/licenses/special-elite.txt) for the big heading-style titles only (the game's name, the village menu's title, the arrival / sighting title, the
// loading screen, the map's title and legend headings, the About headings). `decisions.md` Q682 lists every place.
// WEIGHT: canvas text cannot ask for a weight the engine's draw calls do not name (they build `<style> <size>px <family>`), so the weight is baked into the FACE: the variable file is
// registered twice under the family "Fraunces", once with the single weight BODY_WEIGHT (what an ordinary request of 400 gets: the browser clamps the axis to the face's range) and
// once with BOLD_WEIGHT (what `bold` gets). The device fonts are only the fallback while a face downloads (`fontEpoch()` changes when one arrives, and src/ui/kit.ts's width
// cache is keyed on it, so widths measured in the fallback never stick). loadFonts() also makes Fraunces the engine's default font (`setFontDefault`), so the many direct
// `drawTextScreen` calls need no font argument.
import { setFontDefault } from 'littlejsengine'

const FALLBACK = 'Georgia, "Times New Roman", serif'

/** The font family for body text (all in-game text but the big titles). */
export const uiFont = (): string => `"Fraunces", ${FALLBACK}`

/** The font family for big titles: Special Elite, then the body font until (or if) it has loaded. */
export const titleFont = (): string => `"Special Elite", ${uiFont()}`

/** Fraunces' two weights (the variable axis is 100-900; regular 400 is thin on a canvas at the small sizes of notes, footers and phone labels, so the body is a medium). */
export const BODY_WEIGHT = 500, BOLD_WEIGHT = 700

const UNICODE_LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const UNICODE_LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'

/** The files of Special Elite (the Latin and Latin Extended subsets, weight 400: the font has one weight), with the Unicode ranges Fontsource / Google Fonts give them. */
export const TITLE_FONT_FILES: readonly { file: string; range: string; style: 'normal' | 'italic' }[] = [
  { file: 'special-elite-latin-400-normal.woff2', range: UNICODE_LATIN, style: 'normal' },
  { file: 'special-elite-latin-ext-400-normal.woff2', range: UNICODE_LATIN_EXT, style: 'normal' },
]
/** The files of Fraunces (variable: optical size and weight axes): upright, and italic (the now-playing track title; Pavel 2026-11-24). */
export const BODY_FONT_FILES: readonly { file: string; range: string; style: 'normal' | 'italic' }[] = [
  { file: 'fraunces-latin-opsz-normal.woff2', range: UNICODE_LATIN, style: 'normal' },
  { file: 'fraunces-latin-ext-opsz-normal.woff2', range: UNICODE_LATIN_EXT, style: 'normal' },
  { file: 'fraunces-latin-opsz-italic.woff2', range: UNICODE_LATIN, style: 'italic' },
  { file: 'fraunces-latin-ext-opsz-italic.woff2', range: UNICODE_LATIN_EXT, style: 'italic' },
]

let epoch = 0
/** Changes whenever a font finishes loading: a width measured before it is stale. */
export const fontEpoch = (): number => epoch

/** How long a failed font download waits before its one retry (ms). */
export const FONT_RETRY_MS = 4000

let started = false
/**
 * Starts loading both fonts (once; `base` = import.meta.env.BASE_URL) and makes the body font the engine's default. Each file is fetched ONCE into an ArrayBuffer and every weight
 * face is built from that buffer (building them from the URL made Firefox and WebKit download a variable file twice). A failed download is retried once after FONT_RETRY_MS, then the
 * fallback stays. Safe where there is no FontFace / fetch (tests, old browsers): then only the engine default is set.
 */
export function loadFonts(base: string): void {
  if (started) return
  started = true
  setFontDefault(uiFont())
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || typeof fetch === 'undefined') return
  const get = async (family: string, f: { file: string; range: string; style: 'normal' | 'italic' }, weights: readonly number[]): Promise<void> => {
    const res = await fetch(`${base}assets/fonts/${f.file}`)
    if (!res.ok) throw new Error(`${f.file}: ${res.status}`)
    const buf = await res.arrayBuffer()
    for (const w of weights) {
      const face = new FontFace(family, buf, { weight: String(w), style: f.style, unicodeRange: f.range, display: 'swap' })
      await face.load()
      document.fonts.add(face)
      epoch++
    }
  }
  const go = (family: string, f: { file: string; range: string; style: 'normal' | 'italic' }, weights: readonly number[], retry: boolean): void => {
    get(family, f, weights).catch(() => { if (retry) setTimeout(() => go(family, f, weights, false), FONT_RETRY_MS) /* (else: the fallback stays) */ })
  }
  for (const f of TITLE_FONT_FILES) go('Special Elite', f, [400], true)
  for (const f of BODY_FONT_FILES) go('Fraunces', f, [BODY_WEIGHT, BOLD_WEIGHT], true)
}

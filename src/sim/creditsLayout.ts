// Q772 S5: the ending's credits text and its layout (Pavel 2026-11-30: "WHITE credits": the About tab's credits less its version and web-address lines, then a thanks line). Pure: the caller measures text (src/ui/credits.ts draws it).
import { wrapText } from './uiKit.ts'

export interface CreditsBlock { title: string; lines: string[] }
export interface CreditsRow { text: string; kind: 'title' | 'line' | 'thanks'; /** Pixels from the top of the credits to the row's middle. */ y: number }

/** The credits' blocks from the About tab's sections (src/content/about.ts ABOUT_SECTIONS): every line that is the version (a `{version}` / `{build}` / `{date}` placeholder) or a web address goes; a section left with no title and no lines goes too; the thanks line (`thanks`) is the last block. */
export function creditsOf(sections: readonly { title: string; lines: readonly string[] }[], thanks: string): CreditsBlock[] {
  const drop = (l: string): boolean => /\{(version|build|date)\}/.test(l) || /^https?:\/\//i.test(l.trim())
  const out = sections.map((s) => ({ title: s.title, lines: s.lines.filter((l) => !drop(l) && l.trim() !== '') })).filter((b) => b.title.trim() !== '' || b.lines.length)
  return [...out, { title: thanks, lines: [] }]
}

/** Row sizes as multiples of the text size: a title, the thanks line (the last block's title). */
export const CREDITS_SCALE = { title: 1.3, thanks: 1.9, line: 1, leading: 1.3, gap: 0.8, block: 1.9 } as const

/**
 * Lays the blocks out as centred rows: titles and thanks one line each (wrapped if too wide), paragraphs wrapped to `maxW` px with `measure(text, size, kind)` (px), `size` the body text's size in px. Returns the rows (y from the top of the credits to each row's middle) and the whole height (px).
 */
export function layoutCredits(blocks: readonly CreditsBlock[], o: { maxW: number; size: number; measure: (text: string, size: number, kind: CreditsRow['kind']) => number }): { rows: CreditsRow[]; height: number } {
  const S = CREDITS_SCALE, rows: CreditsRow[] = []
  let y = 0
  blocks.forEach((b, bi) => {
    const last = bi === blocks.length - 1 && b.lines.length === 0, kind: CreditsRow['kind'] = last ? 'thanks' : 'title', sz = o.size * (last ? S.thanks : S.title)
    if (bi > 0) y += o.size * S.block
    if (b.title.trim() !== '') for (const t of wrapText(b.title, o.maxW, (s) => o.measure(s, sz, kind))) { rows.push({ text: t, kind, y: y + sz * 0.5 }); y += sz * S.leading }
    b.lines.forEach((l, li) => {
      if (li > 0 || b.title.trim() !== '') y += o.size * S.gap
      for (const t of wrapText(l, o.maxW, (s) => o.measure(s, o.size, 'line'))) { rows.push({ text: t, kind: 'line', y: y + o.size * 0.5 }); y += o.size * S.leading }
    })
  })
  return { rows, height: y }
}

/** The credits' top edge (px from the top of the screen) at `u` (0..1 of the roll): they start just below the bottom of the screen at an even speed and end just above its top, or, with `lastY` (the last row's middle, from the top of the credits), with that row resting in the middle of the screen. */
export const creditsTop = (u: number, viewH: number, contentH: number, lastY?: number): number => {
  const end = lastY === undefined ? -contentH : viewH / 2 - lastY
  return viewH + Math.max(0, Math.min(1, u)) * (end - viewH)
}

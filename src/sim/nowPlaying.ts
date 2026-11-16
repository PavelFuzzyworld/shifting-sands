// The "now playing" title on the pause screen (Pavel, 2026-11-16: "when the game is paused, put the title of the current piece in the upper left corner, as nice big text").
// PURE layout, tested (test/nowPlaying.test.ts): where the three lines go and how big, given the screen, the pause menu's panel and a text measure. src/ui/nowPlaying.ts draws it.
export interface NowPlayingLayout {
  /** Left edge and the baseline-centre y of each line (canvas px). */
  x: number
  labelY: number; titleY: number; composerY: number
  labelSize: number; titleSize: number; composerSize: number
}
/** Text width at size 1 for a line (the game measures with the canvas; tests use a fake). */
export type Measure = (text: string, which: 'label' | 'title' | 'composer') => number

/** The block sits in the upper left corner, in the space left of the menu panel (desktop: 1280 x 720 leaves 360 px). Where that column is too narrow (a phone, where the panel
 *  fills the width) it goes in the strip above the panel instead, on one line's height; with no room for a 14 x s px title at all, null (not drawn). `s` = the design scale (touch: canvas px per CSS px, so the cut-off is 14 CSS px on any phone). */
export function nowPlayingLayout(w: number, h: number, panel: { x: number; y: number; w: number; h: number }, s: number, label: string, title: string, composer: string, measure: Measure): NowPlayingLayout | null {
  const m = Math.max(10, 24 * s), colW = panel.x - 2 * m
  const fit = (want: number, text: string, which: 'label' | 'title' | 'composer', width: number): number => Math.min(want, width / Math.max(1e-6, measure(text, which)))
  if (colW >= 150 * s && colW >= 120) { // the column left of the panel: three lines, the title as big as fits (at most 64 x s and 12 % of the height)
    const titleSize = fit(Math.min(64 * s, 0.12 * h), title, 'title', colW), labelSize = fit(Math.max(12, 0.32 * titleSize), label, 'label', colW), composerSize = fit(Math.max(13, 0.42 * titleSize), composer, 'composer', colW)
    const labelY = m + labelSize / 2, titleY = labelY + labelSize / 2 + 0.1 * titleSize + titleSize / 2, composerY = titleY + titleSize / 2 + 0.15 * composerSize + composerSize / 2
    return { x: m, labelY, titleY, composerY, labelSize, titleSize, composerSize }
  }
  const strip = panel.y - 4 * s, mm = Math.min(m, 12 * s) // the strip above the panel: title and composer on one line
  const titleSize = Math.min(0.8 * strip, fit(40 * s, `${title} — ${composer}`, 'title', w - 2 * mm))
  if (titleSize < 14 * s) return null
  return { x: mm, labelY: -1e4, titleY: strip / 2 + 2 * s, composerY: strip / 2 + 2 * s, labelSize: 0, titleSize, composerSize: 0.5 * titleSize }
}

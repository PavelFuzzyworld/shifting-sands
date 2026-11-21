// UI toolkit maths (Q296), PURE: no engine, no DOM (src/ui/kit.ts draws with it). Rectangles, stacked rows, picking, list selection and scrolling,
// word wrapping against a caller-supplied measure function, and nine-slice / three-slice rectangle lists for stretching a panel sprite without
// stretching its corners.
export interface Rect { x: number; y: number; w: number; h: number }
export interface SliceRect { src: Rect; dst: Rect }
/** One row of a hub menu (the village menu, the train menu): what it says, whether it can be chosen, and the small grey note at its right (disabled rows). */
export interface MenuRow<Id extends string = string> { id: Id; label: string; enabled: boolean; note?: string; /** Q380: a value row: left / right (and a tap on its left / right part) step the value back / on; drawn with arrows. */ adjust?: boolean }

/** `r` shrunk by `by` on every side (never below 0 wide or high). */
export function insetRect(r: Rect, by: number): Rect {
  const w = Math.max(0, r.w - 2 * by), h = Math.max(0, r.h - 2 * by)
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }
}

/** `n` rows of height `rowH` stacked down from the top of `rect`, `gap` apart, each as wide as `rect`. */
export function stackRows(rect: Rect, n: number, rowH: number, gap = 0): Rect[] {
  return Array.from({ length: n }, (_, i) => ({ x: rect.x, y: rect.y + i * (rowH + gap), w: rect.w, h: rowH }))
}

/** The index of the first rectangle containing (x, y), or -1. Edges count as inside on the left / top only. */
export function pickRect(rects: readonly Rect[], x: number, y: number): number {
  return rects.findIndex((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)
}

/** Moves a selection `dir` (-1 up, +1 down) over the enabled items, wrapping; unchanged when none is enabled. */
export function moveSel<T extends { enabled: boolean }>(items: readonly T[], sel: number, dir: -1 | 1): number {
  for (let k = 1; k <= items.length; k++) { const j = (sel + dir * k + items.length * 2) % items.length; if (items[j]!.enabled) return j }
  return sel
}

/** The first visible index of a list of `count` items with `visible` rows on screen that keeps `sel` in view (and near the middle). */
export function scrollWindow(sel: number, count: number, visible: number): number {
  if (visible >= count) return 0
  return Math.max(0, Math.min(count - visible, sel - Math.floor(visible / 2)))
}

/** Breaks `text` into lines no wider than `maxW` by `measure`: at spaces, at "\n", and inside a word that is wider than a line on its own. */
export function wrapText(text: string, maxW: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    const flush = (): void => { if (line !== '') out.push(line); line = '' }
    for (const word of para.split(/[^\S\u00a0]+/).filter((w) => w !== '')) { // (a no-break space keeps its words together: '40\u00a0{coin}', Q549)
      if (line !== '' && measure(`${line} ${word}`) <= maxW) { line = `${line} ${word}`; continue }
      flush()
      let rest = word
      while (measure(rest) > maxW && rest.length > 1) { // a word wider than a line: the longest prefix that fits (at least one character)
        let n = rest.length - 1
        while (n > 1 && measure(rest.slice(0, n)) > maxW) n--
        out.push(rest.slice(0, n))
        rest = rest.slice(n)
      }
      line = rest
    }
    if (line !== '') out.push(line)
    else if (para.trim() === '') out.push('')
  }
  return out
}

/** Source and destination edges for one axis: two corner sizes (`a`, `b`, scaled; shrunk proportionally if they do not fit in `len`), the destination edges rounded to whole pixels so neighbours share them exactly. */
function axis(d0: number, len: number, srcLen: number, a: number, b: number, scale: number): { s: number[]; d: number[] } {
  let da = a * scale, db = b * scale
  if (da + db > len) { const k = da + db > 0 ? len / (da + db) : 0; da *= k; db *= k }
  const e0 = Math.round(d0), e3 = Math.round(d0 + len), e1 = Math.min(e3, Math.max(e0, Math.round(d0 + da))), e2 = Math.max(e1, Math.min(e3, Math.round(d0 + len - db)))
  return { s: [0, a, srcLen - b, srcLen], d: [e0, e1, e2, e3] }
}

/** The 9 pieces (row by row, top left first) of a `src`-sized sprite with insets [left, top, right, bottom] drawn into `dst`: corners keep inset * scale, edges and centre stretch. */
export function nineSliceRects(dst: Rect, src: { w: number; h: number }, inset: readonly [number, number, number, number], scale: number): SliceRect[] {
  const X = axis(dst.x, dst.w, src.w, inset[0], inset[2], scale), Y = axis(dst.y, dst.h, src.h, inset[1], inset[3], scale), out: SliceRect[] = []
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    out.push({ src: { x: X.s[i]!, y: Y.s[j]!, w: X.s[i + 1]! - X.s[i]!, h: Y.s[j + 1]! - Y.s[j]! }, dst: { x: X.d[i]!, y: Y.d[j]!, w: X.d[i + 1]! - X.d[i]!, h: Y.d[j + 1]! - Y.d[j]! } })
  }
  return out
}

/** The 3 pieces of a horizontal bar sprite with insets [left, right]: the ends keep inset * scale wide, the middle stretches; the height fills `dst`. */
export function threeSliceRects(dst: Rect, src: { w: number; h: number }, inset: readonly [number, number], scale: number): SliceRect[] {
  const X = axis(dst.x, dst.w, src.w, inset[0], inset[1], scale), y0 = Math.round(dst.y), y1 = Math.round(dst.y + dst.h)
  return [0, 1, 2].map((i) => ({ src: { x: X.s[i]!, y: 0, w: X.s[i + 1]! - X.s[i]!, h: src.h }, dst: { x: X.d[i]!, y: y0, w: X.d[i + 1]! - X.d[i]!, h: y1 - y0 } }))
}

/** A slider bar (the UI Pack's 96 x 16 slide sprites: a 16 px circle at each end and a line between) over `r` at level `f` (0..1), as sprite pieces that never stretch a circle (Pavel, 2026-11-16: "the circles should stay circles").
 *  `track`: the white bar, its end circles kept round (`r.h` x `r.h`), only the line between them stretched. `fill` (none at f = 0, so 0 % is all white): the blue bar's left circle at the
 *  track's left end, its right circle as the KNOB at the level (its centre moves from the left circle's centre at 0 to the right circle's centre at 1), the blue line between them; at 50 % that is
 *  a blue circle left, a blue circle in the middle and the white circle right. */
export function sliderPieces(r: Rect, f: number, src: { w: number; h: number } = { w: 96, h: 16 }, cap = 16): { track: SliceRect[]; fill: SliceRect[] } {
  const d = r.h * (cap / src.h), y = Math.round(r.y), h = Math.round(r.y + r.h) - y
  const left = { x: 0, y: 0, w: cap, h: src.h }, mid = { x: cap, y: 0, w: src.w - 2 * cap, h: src.h }, right = { x: src.w - cap, y: 0, w: cap, h: src.h }
  const bar = (x0: number, x1: number): SliceRect[] => [ // circles at x0 and x1 - d (they may overlap when the bar is shorter than two circles), the line between their centres
    ...(x1 - x0 > d ? [{ src: mid, dst: { x: x0 + d / 2, y, w: x1 - x0 - d, h } }] : []),
    { src: left, dst: { x: x0, y, w: d, h } },
    { src: right, dst: { x: x1 - d, y, w: d, h } },
  ]
  const k = Math.max(0, Math.min(1, f))
  return { track: bar(r.x, r.x + r.w), fill: k > 0 ? bar(r.x, r.x + d + k * (r.w - d)) : [] }
}

/** Q527: the pack's SLIDER as in its sample: a track with round end caps (`r.h` tall), a filled part from the left end to the handle, and the pentagon HANDLE (24 x 32 source, drawn `HANDLE_K` x the track's height) whose centre runs from the left cap's centre (0) to the right cap's centre (1). A stepped slider (`steps` >= 2) also has a dot at every step between the caps (`on` = the handle has passed it). */
export const HANDLE_K = 2.2
export interface HandleSlider { track: SliceRect[]; fill: SliceRect[]; handle: Rect; dots: { x: number; y: number; d: number; on: boolean }[] }
export function handleSliderParts(r: Rect, f: number, steps = 0, src: { w: number; h: number } = { w: 96, h: 16 }, cap = 16): HandleSlider {
  const k = Math.max(0, Math.min(1, f)), d = r.h, travel = Math.max(0, r.w - d), hx = r.x + d / 2 + k * travel, cy = r.y + r.h / 2
  const hh = r.h * HANDLE_K, hw = hh * 0.75
  const bars = sliderPieces(r, 1, src, cap), fillBar = sliderPieces({ x: r.x, y: r.y, w: Math.max(d, hx + d / 2 - r.x), h: r.h }, 1, src, cap).track
  const dots = steps >= 2 ? Array.from({ length: steps - 2 }, (_, j) => { const t = (j + 1) / (steps - 1); return { x: r.x + d / 2 + t * travel, y: cy, d, on: t <= k + 1e-9 } }) : []
  return { track: bars.track, fill: fillBar, handle: { x: hx - hw / 2, y: cy - hh / 2, w: hw, h: hh }, dots }
}
/** Where along a slider track (0..1) the point x is: the handle's centre follows the pointer between the end caps' centres. */
export function sliderFrac(r: Rect, x: number): number {
  const d = r.h, travel = r.w - d
  return travel <= 0 ? 0 : Math.max(0, Math.min(1, (x - r.x - d / 2) / travel))
}
/** The step (0..steps-1) nearest to a position along a slider, and the position of a step. */
export const stepFromFrac = (f: number, steps: number): number => Math.max(0, Math.min(steps - 1, Math.round(Math.max(0, Math.min(1, f)) * (steps - 1))))
export const fracOfStep = (i: number, steps: number): number => (steps <= 1 ? 0 : Math.max(0, Math.min(1, i / (steps - 1))))
/** The area that grabs a slider: the track grown to the handle's width at each end and to the full height of its row (`rowTop`, `rowH`), so a finger or a mouse need not hit the thin track. */
export function sliderGrab(r: Rect, rowTop: number, rowH: number): Rect {
  const hw = r.h * HANDLE_K * 0.75
  return { x: r.x - hw / 2, y: rowTop, w: r.w + hw, h: rowH }
}

// The world map on a parchment (Q449, Pavel 2026-11-18): where everything of the map screen sits. PURE (no engine, no DOM; the drawing is src/ui/map.ts).
// A parchment (brown border, beige paper) fills the screen but for a margin. The MAP is a rectangle inside it; the world <-> screen maths of src/sim/mapView.ts and src/sim/mapCursor.ts
// work in the map's OWN coordinates (0..map.w, 0..map.h), so a screen point goes through `toMap` first and a click outside the rectangle is `inRect`-false (ignored).
// Desktop: title + stats across the top, the legend written on the right, the readout under the map, the controls along the bottom. Touch: the buttons (X, WP, LEGEND) own the top right, the map
// is the left part, the right column holds the title / stats (or the legend), the footer hints run along the bottom.
import { legendLabels, legendLayout, legendRows, legendTop, type LegendLayout, type LegendPage, type LegendPanel, type LegendRect } from './mapLegend.ts'

export type Rect = LegendRect
export interface MapLayout {
  touch: boolean
  /** The size factor of the desktop layout (1 at 1280 x 720). */
  s: number
  parch: Rect
  /** Where the parchment's content may go (inside the border). */
  inner: Rect
  /** The map's rectangle (screen px). */
  map: Rect
  /** Title + stats: desktop = the strip across the top; touch = beside / below the buttons. */
  title: Rect
  /** The cursor readout strip under the map (desktop only; touch draws it over the map). */
  readout?: Rect
  footer: Rect
  /** The legend written on the right (absent when the legend is off); `L.rect` is absolute. */
  legend: LegendPanel
}

/** Size factor of the desktop layout. */
export const mapScale = (w: number, h: number): number => Math.max(0.6, Math.min(w / 1280, h / 720))
/** Height of the controls footer on the parchment (desktop: two rows of glyph + effect pairs). */
export const footerHeight = (w: number, h: number): number => Math.round(86 * mapScale(w, h))

export const inRect = (r: Rect, sx: number, sy: number): boolean => sx >= r.x && sy >= r.y && sx < r.x + r.w && sy < r.y + r.h
/** A screen point in the map's own coordinates. */
export const toMap = (r: Rect, sx: number, sy: number): [number, number] => [sx - r.x, sy - r.y]

/** `btns`: touch only: the union of the X / WP / LEGEND buttons (screen px); `closeRect` presence = touch. */
export function mapLayout(w: number, h: number, page: LegendPage, part: number, opts: { wind: boolean; trainPlan: boolean }, closeRect?: Rect, btns?: Rect, touchScale = 1): MapLayout {
  const touch = !!closeRect, k = touchScale, s = touch ? Math.max(0.5, Math.min(w, h * 1.7) / 1280) : mapScale(w, h)
  const m = Math.round((touch ? 5 * k : 20 * s)), pad = Math.round(touch ? 13 * k : 26 * s), g = Math.round((touch ? 6 * k : 12 * s))
  const parch: Rect = { x: m, y: m, w: w - 2 * m, h: h - 2 * m }
  const inner: Rect = { x: parch.x + pad, y: parch.y + pad, w: parch.w - 2 * pad, h: parch.h - 2 * pad }
  const footH = touch ? Math.round(36 * k) : footerHeight(w, h)
  const footer: Rect = { x: inner.x, y: inner.y + inner.h - footH, w: inner.w, h: footH }
  const midBottom = footer.y - g
  const titleH = touch ? 0 : Math.round(54 * s), readoutH = touch ? 0 : Math.round(46 * s)
  const midTop = inner.y + titleH
  const top = touch ? Math.max(inner.y, legendTop(closeRect) - 0) : midTop
  let legend: LegendPanel = { rows: [], slots: [], mapW: 0, part: 0, parts: 0 }
  let L: LegendLayout | undefined
  if (page !== 'off') {
    const all = legendRows(page, opts), lb = legendLabels(all), l = legendLayout(inner.w, h, lb.marks, lb.grounds, top, k, midBottom)
    L = { ...l, rect: { ...l.rect, x: l.rect.x + inner.x } }
    const p = Math.min(Math.max(0, part), L.parts.length - 1)
    legend = { L, rows: all, slots: L.parts[p]!, mapW: 0, part: p, parts: L.parts.length }
  }
  const sideX = L ? L.rect.x : touch && btns ? btns.x : inner.x + inner.w // (touch with the legend off: the right column is as wide as the buttons need)
  const mapW = Math.max(40, Math.floor(sideX - g - inner.x))
  const map: Rect = { x: inner.x, y: midTop, w: touch ? mapW : L ? mapW : inner.w, h: Math.max(40, midBottom - midTop - (readoutH ? readoutH + g : 0)) }
  legend.mapW = map.w
  let title: Rect, readout: Rect | undefined
  if (touch) {
    const bBottom = closeRect!.y + closeRect!.h
    title = L ? { x: L.rect.x, y: inner.y, w: Math.max(0, (btns?.x ?? inner.x + inner.w) - g - L.rect.x), h: bBottom - inner.y } : { x: map.x + map.w + g, y: bBottom + g, w: Math.max(0, inner.x + inner.w - (map.x + map.w + g)), h: Math.max(0, midBottom - bBottom - g) }
  } else {
    title = { x: inner.x, y: inner.y, w: inner.w, h: titleH }
    readout = { x: map.x, y: map.y + map.h + g, w: map.w, h: readoutH }
  }
  return { touch, s, parch, inner, map, title, readout, footer, legend }
}

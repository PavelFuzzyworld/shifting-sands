// The compass strip (Q717, Pavel 2026-11-27), drawn along the top of the screen: NO backing (Pavel 2026-11-27: "please change the compass strip to be clear (no dimming) and white borders": the scene shows through undimmed) but a thin white border, ticks every 15 deg, the eight compass letters (N in gold) and the marks of
// src/sim/compassStrip.ts (the minimap's own symbols, smaller; a far mark is smaller and fainter, the waypoint and the next race gate pinned at the edge are faded).
// Everything in screen px (LittleJS screen space, like drawSpeed in src/main.ts). `scale` = the HUD scale (desktop k; touch the CSS scale), `strip` = the rect of HudLayout.compass.
import { Color, drawPoly, drawRect, drawTextScreen, mainContext, vec2 } from 'littlejsengine'
import { COMPASS_TEXT } from '../content/legend.ts'
import { compassTicks, edgeAlpha, stripX, type StripMark, type StripRect } from '../sim/compassStrip.ts'
import { MARK_RGB } from '../sim/mapLegend.ts'
import { TUNING } from '../sim/tuning.ts'
import { drawIcon } from './icons.ts'
import { drawGhostMark, drawMarkSymbol, drawPirateMark, drawStormSymbol, drawTraderMark } from './mapSymbols.ts'

const BORDER = new Color(1, 1, 1, 0.85)
const SHADE_A = 0.55 // (a soft dark edge under the ticks: they stay readable on bright sand without any backing)
const BLACK = new Color(0, 0, 0)
const GOLD = new Color(1, 0.84, 0.3)
const GATE = new Color(MARK_RGB.raceMark[0], MARK_RGB.raceMark[1], MARK_RGB.raceMark[2])
const FLAG = new Color(MARK_RGB.waypoint[0], MARK_RGB.waypoint[1], MARK_RGB.waypoint[2])

// Scratch colours, reused every frame (no allocation per tick).
const cText = new Color(), cEdge = new Color(), cTick = new Color(), cShade = new Color()

export interface CompassArgs { strip: StripRect; yaw: number; scale: number; marks: readonly StripMark[]; now: number }

/** One mark's picture centred at (x, y): `k` scales the minimap symbol; `alpha` fades it (the pirate's own fade is passed to its drawer). */
function drawMark(m: StripMark, x: number, y: number, k: number, now: number): void {
  const ctx = mainContext
  ctx.save()
  ctx.globalAlpha *= m.kind === 'pirate' ? 1 : m.alpha // (the icons and the canvas marks both honour the context's alpha)
  switch (m.kind) {
    case 'trader': drawTraderMark(x, y, 0, k); break // (arrows point up: the strip shows where a ship IS, not where it heads)
    case 'pirate': drawPirateMark(x, y, 0, m.alpha, k); break
    case 'ghost': drawGhostMark(x, y, now, 1, k); break
    case 'storm': drawStormSymbol(x, y, k, 1); break // (Q741: one blob; the legend's sample shows two)
    case 'waypoint': drawIcon('flag', x + 2 * k, y, 30 * k, FLAG, { outline: '#000' }); break
    case 'raceGate': drawIcon('flag', x + 2 * k, y, 30 * k, GATE, { outline: '#000' }); break
    default: drawMarkSymbol(m.kind, x, y, k, now)
  }
  ctx.restore()
}

export function drawCompass(a: CompassArgs): void {
  const { strip: r, yaw, scale: k } = a, C = TUNING.compass, cx = r.x + r.w / 2
  const box = (x: number, y: number, w: number, h: number, c: Color): void => drawRect(vec2(x + w / 2, y + h / 2), vec2(w, h), c, 0, false, true)
  const bottom = r.y + r.h, bw = Math.max(1.5, 1.75 * k) // the border: four thin white bars round the rect
  box(r.x, r.y, r.w, bw, BORDER); box(r.x, bottom - bw, r.w, bw, BORDER); box(r.x, r.y, bw, r.h, BORDER); box(r.x + r.w - bw, r.y, bw, r.h, BORDER)
  for (const t of compassTicks(yaw, C.halfSpan, C.minorStep)) {
    const x = stripX(t.rel, C.halfSpan, r), al = edgeAlpha(t.rel, C.halfSpan, C.edgeFade)
    if (x === undefined || al <= 0.01) continue
    if (t.key) {
      const north = t.key === 'n', size = (t.major ? 0.46 : 0.34) * r.h, a = (t.major ? 0.95 : 0.7) * al
      if (north) cText.set(GOLD.r, GOLD.g, GOLD.b, al); else cText.set(1, 1, 1, a)
      drawTextScreen(COMPASS_TEXT[t.key], vec2(x, r.y + 0.34 * r.h), size, cText, Math.max(2, 3 * k * 0.8), cEdge.set(0, 0, 0, al), 'center')
    }
    const th = (t.key ? 0.2 : 0.12) * r.h, tw = Math.max(1, (t.major ? 2 : 1.4) * k)
    box(x - tw / 2 - 1, bottom - bw - th - 1, tw + 2, th + 1, cShade.set(0, 0, 0, SHADE_A * al))
    box(x - tw / 2, bottom - bw - th, tw, th, cTick.set(1, 1, 1, (t.key ? 0.95 : 0.8) * al))
  }
  const mk = Math.min(0.75 * k, (r.h - 2 * bw - 2) / 28) // (the minimap symbols are about 28 px across: 0.75 k on a desktop strip (30 k high); a shorter strip (touch, 24 high) scales them to fit INSIDE the border, so a mark never covers it)
  for (const m of a.marks) {
    const x = stripX(m.rel, C.halfSpan, r)
    if (x !== undefined) drawMark(m, x, r.y + 0.52 * r.h, mk * m.scale, a.now)
  }
  const c = 5 * k // the caret: the middle of the screen, at the strip's lower edge
  drawPoly([vec2(-c, 0), vec2(c, 0), vec2(0, 1.1 * c)], new Color(1, 1, 1, 0.8), 0, BLACK, vec2(cx, bottom), 0, false, true)
}

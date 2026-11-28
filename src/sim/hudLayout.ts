// The HUD layout (Q328): where every persistent HUD element goes, from one pure function, so a test can check them all at every screen size.
// Pavel's rule (2026-11-15/16): NOTHING in the CENTRE of the screen during play; persistent info (minimap, clock, speed, later money / hull) in the CORNERS;
// short-lived text (toasts, prompts, "why not" reasons) on the BOTTOM edge. Only modal menus, cinematics and help the player turns on may cover the centre.
// EXCEPTION (Q414, Pavel 2026-11-18, choice c): the message stack starts just above the prompt slot and its older lines rise toward the centre (src/main.ts drawToast).
//
//   desktop : minimap top-left; clock top-right (money / hull reserved under it); speed bottom-right (knots); waypoint line under the minimap;
//             scene line right of the minimap; prompt + toast in the bottom band, centred. Everything scales by k = clamp(min(W/1280, H/720), 1, 1.5).
//   touch   : the left column under Pause + the minimap: clock (time + phase), money / hull, waypoint line, scene line; speed bottom-right left of the lever;
//             prompt + toast in the bottom band between the steer zone's edge and the speed readout. While a village / train / Quests menu fills the screen the
//             toast goes to the top band between the corner buttons (Q331); in a cinematic into the top letterbox bar (between Pause and SKIP on touch).
// Pure (no engine, no DOM): the drawing is in src/main.ts; the touch widgets' rectangles come in as plain data (src/input/touch.ts TouchLayout fits).
import { TOUCH_TOP_BAND, bandGap } from './villageMenu.ts'

export interface HudRect { x: number; y: number; w: number; h: number }
/** What the layout needs of the touch widgets (a TouchLayout fits this): the safe area and the rectangles that carry fingers. */
export interface HudTouchInput { scale: number; safe: HudRect; lever: HudRect; interact: HudRect; minimap: HudRect; buttons: Readonly<Record<string, HudRect>> }
export interface HudOptions { touch?: HudTouchInput; /** Q717: the compass strip is on (default true). Touch only: with it off the race line keeps its old place in the top band. */ compass?: boolean }

export interface HudLayout {
  touch: boolean
  /** Pixels per layout unit: desktop k = clamp(min(W/1280, H/720), 1, 1.5); touch = the canvas pixels per CSS pixel. */
  scale: number
  /** The area the HUD may use (the whole canvas on desktop, the safe area on touch). */
  safe: HudRect
  /** The centre of the screen: empty during play. */
  centre: HudRect
  /** The round minimap (the position readout takes its place when the minimap is off). */
  minimap: { cx: number; cy: number; r: number }
  /** Time + phase word. Desktop: right-aligned at the rect's right edge; touch: left-aligned at its left edge. */
  clock: HudRect
  /** Lines under / beside the clock: 'Quality: auto (...)' and TIME FROZEN. */
  clockExtra: HudRect
  /** Reserved for money / hull (Q319-322): nothing is drawn there yet. */
  status: HudRect
  /** One line in knots, centre-aligned in this rect. */
  speed: HudRect
  /** 'Waypoint 420 m NE', left-aligned. */
  waypoint: HudRect
  /** Q717 (Pavel 2026-11-27): the compass strip along the top. Desktop: the top centre (above the race line). Touch: the free stretch of the top band between the minimap and the first button (the same gap a fight's toasts use), level with the buttons; undefined when that stretch is under 140 px wide (a phone too narrow to read it). */
  compass: HudRect | undefined
  /** The debug scene line, left-aligned (may wrap). */
  scene: HudRect
  /** Bottom band, upper slot: the interaction prompt or the reason it cannot be used (stays while it applies). */
  prompt: HudRect
  /** Bottom band, lower slot: the toast (fades). */
  toast: HudRect
  /** Q239: the race timer ('0:24.6 · Mark 3 of 6', 'Start' while armed), centred: desktop the top centre, touch the top band's gap between the corner buttons. */
  race: HudRect
  /** Touch only: the top band between the corner buttons where the toast goes while a menu fills the screen (Q331). */
  topBand: HudRect
  /** Q525, touch only: the top band's free stretch while the minimap shows (between the minimap and the first button right of it), where a fight's toasts go (the 'map' spot lay over the top-right buttons). Desktop: the 'map' spot is clear, so this equals `topBand`. */
  fightBand: HudRect
  /** The top letterbox bar's free stretch for a toast during a cinematic: desktop the whole width, touch from the left edge to SKIP (Q578: Pause sits right of SKIP, in the corner). */
  cineBand: HudRect
  /** Font sizes (px). */
  size: { clockTime: number; clockPhase: number; speed: number; waypoint: number; scene: number; toast: number; prompt: number; extra: number }
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
/** Desktop HUD scale (Pavel's answer 9): 1 up to 1280x720, x1.5 at 1920x1080. */
export const desktopScale = (w: number, h: number): number => clamp(Math.min(w / 1280, h / 720), 1, 1.5)
/** Estimated width of a bold sans text: LittleJS draws about 0.58 of the size per character. */
/** The longest time-of-day word the clock shows ('Afternoon'; src/content/clock.ts: a test pins this to the real words): the clock's text size is chosen so that many characters fit its box. */
export const CLOCK_CHARS = 9
export const textWidth = (len: number, size: number): number => len * size * 0.58
/** The size at which `len` characters fit in `width` px: at most `max`, at least `min` (the caller then wraps or accepts the overflow). */
export const fitSize = (len: number, width: number, max: number, min: number): number => Math.max(min, Math.min(max, width / Math.max(1, len * 0.58)))

/** Knots (Pavel's answer 10: the one speed readout): 1 m/s = 1.94384 kn. */
export const KNOTS_PER_MS = 1.94384
export const speedLabel = (ms: number): string => `${(ms * KNOTS_PER_MS).toFixed(0)} kn`

export function hudLayout(w: number, h: number, o: HudOptions = {}): HudLayout {
  const t = o.touch
  if (t) return touchHud(t, o.compass !== false)
  const k = desktopScale(w, h), m = 16 * k
  const safe: HudRect = { x: 0, y: 0, w, h }
  const centre: HudRect = { x: 0.25 * w, y: 0.2 * h, w: 0.5 * w, h: 0.6 * h }
  const r = Math.max(70, Math.min(0.13 * h, 100 * k))
  const speed: HudRect = { x: w - m - 150 * k, y: h - m - 44 * k, w: 150 * k, h: 44 * k }
  const clock: HudRect = { x: w - m - 150 * k, y: m, w: 150 * k, h: 56 * k }
  const clockExtra: HudRect = { x: w - m - 210 * k, y: clock.y + clock.h + 2 * k, w: 210 * k, h: 44 * k }
  const minimap = { cx: m + r, cy: m + r, r }
  const status: HudRect = { x: w - m - 150 * k, y: clockExtra.y + clockExtra.h + 2 * k, w: 150 * k, h: 44 * k }
  const colW = Math.min(300 * k, centre.x - m - 4 * k)
  const waypoint: HudRect = { x: m, y: m + 2 * r + 6 * k, w: colW, h: 30 * k }
  const sx = m + 2 * r + 12 * k
  const compass: HudRect = { x: centre.x, y: m, w: centre.w, h: 30 * k }
  const raceRect: HudRect = { x: centre.x, y: m + 38 * k, w: centre.w, h: 40 * k } // (below the compass strip)
  const scene: HudRect = { x: sx, y: raceRect.y + raceRect.h + 4 * k, w: Math.max(100, clockExtra.x - 12 * k - sx), h: Math.max(20 * k, Math.min(44 * k, centre.y - (raceRect.y + raceRect.h + 4 * k))) } // (Q717: under the compass strip and the race line, so a race test scene's lines do not overlap; a debug line, test scenes only)
  const toast: HudRect = { x: centre.x, y: h - 44 * k, w: centre.w, h: 38 * k }
  const prompt: HudRect = { x: centre.x, y: toast.y - 2 * k - 72 * k, w: centre.w, h: 72 * k }
  return {
    touch: false, scale: k, safe, centre, minimap, clock, clockExtra, status, speed, waypoint, compass, scene, prompt, toast, race: raceRect,
    topBand: { x: centre.x, y: m, w: centre.w, h: 36 * k }, fightBand: { x: centre.x, y: m, w: centre.w, h: 36 * k }, cineBand: { x: centre.x, y: 0, w: centre.w, h: 36 * k },
    size: { clockTime: Math.min(36 * k, fitSize(CLOCK_CHARS, 150 * k, 36 * k, 1)), clockPhase: 18 * k, speed: 30 * k, waypoint: 24 * k, scene: 17 * k, toast: 32 * k, prompt: 30 * k, extra: 16 * k },
  }
}

function touchHud(t: HudTouchInput, compassOn: boolean): HudLayout {
  const k = t.scale, M = 12 * k, s = t.safe, bottom = s.y + s.h
  const colRight = s.x + 0.3 * s.w
  const colX = s.x + M, colW = Math.max(60 * k, colRight - colX - 4 * k)
  const mm = t.minimap, r = mm.w / 2
  const clock: HudRect = { x: colX, y: mm.y + mm.h + 4 * k, w: Math.min(84 * k, colW), h: 44 * k }
  const clockExtra: HudRect = { x: clock.x + clock.w + 4 * k, y: clock.y, w: Math.max(40 * k, colW - clock.w - 4 * k), h: 44 * k }
  const status: HudRect = { x: colX, y: clock.y + clock.h + 2 * k, w: colW, h: 18 * k }
  const waypoint: HudRect = { x: colX, y: status.y + status.h + 2 * k, w: colW, h: 24 * k }
  const scene: HudRect = { x: colX, y: waypoint.y + waypoint.h + 2 * k, w: colW, h: 26 * k }
  const cx = t.lever.x - 70 * k
  const speed: HudRect = { x: cx - 55 * k, y: bottom - M - 40 * k, w: 110 * k, h: 40 * k }
  const bandX0 = s.x + M, bandX1 = speed.x - 8 * k
  const toast: HudRect = { x: bandX0, y: bottom - 8 * k - 26 * k, w: Math.max(40, bandX1 - bandX0), h: 26 * k }
  const prompt: HudRect = { x: bandX0, y: toast.y - 2 * k - 26 * k, w: toast.w, h: 26 * k }
  const cg = bandGap([t.buttons.pause!, t.buttons.map!], s.x, s.x + s.w, Infinity)
  const lowest = Math.max(s.y + M + 56 * k, ...Object.values(t.buttons).map((b) => b.y + b.h))
  const centre: HudRect = { x: s.x + 0.3 * s.w, y: lowest, w: 0.4 * s.w, h: s.y + 0.8 * s.h - lowest }
  const band = TOUCH_TOP_BAND * k, g = bandGap(Object.entries(t.buttons).map(([, b]) => b), s.x, s.x + s.w, band), pad = 8 * k
  const fg = bandGap(Object.entries(t.buttons).map(([, b]) => b), mm.x + mm.w + pad, s.x + s.w, band) // (Q525: right of the minimap, left of the first button there)
  // Q717: the strip level with the buttons' top, 24 k high; the race line moves under it (still inside the buttons' 56 k rows) when the strip shows
  const pb = t.buttons.pause!, cw = fg.x1 - fg.x0 - pad
  const compass: HudRect | undefined = compassOn && cw >= 140 * k ? { x: fg.x0, y: pb.y + 2 * k, w: cw, h: 24 * k } : undefined
  const race: HudRect = compass ? { x: compass.x, y: compass.y + compass.h + 2 * k, w: compass.w, h: 26 * k } : { x: g.x0 + pad, y: band / 2 - 14 * k, w: Math.max(40, g.x1 - g.x0 - 2 * pad), h: 28 * k }
  return {
    touch: true, scale: k, safe: s, centre, minimap: { cx: mm.x + r, cy: mm.y + r, r }, clock, clockExtra, status, speed, waypoint, compass, scene, prompt, toast, race,
    topBand: { x: g.x0 + pad, y: band / 2 - 14 * k, w: Math.max(40, g.x1 - g.x0 - 2 * pad), h: 28 * k }, fightBand: { x: fg.x0, y: band / 2 - 22 * k, w: Math.max(40, fg.x1 - fg.x0 - pad), h: 44 * k }, cineBand: { x: cg.x0 + pad, y: 0, w: Math.max(40, cg.x1 - cg.x0 - 2 * pad), h: 28 * k },
    size: { clockTime: Math.min(26 * k, fitSize(CLOCK_CHARS, clock.w, 26 * k, 1)), clockPhase: 15 * k, speed: 28 * k, waypoint: 16 * k, scene: 13 * k, toast: 20 * k, prompt: 18 * k, extra: 12 * k },
  }
}

/** Text laid out in a box: the lines joined by '\n' (LittleJS draws them centred on the position, one `size` apart) and the font size. */
export interface FittedText { text: string; size: number; lines: number }
/** Breaks `text` at spaces into at most `maxLines` lines and picks the line count that allows the LARGEST font (at most `max`) inside `w` x `h` (a line is `size` high, a character 0.58 `size` wide); fewer lines win a tie. The size may come out under `min` when the text is simply too long: tests check the real strings. */
const fitCache = new Map<string, FittedText>() // (fitText runs every frame a toast / reason / scene line shows: the same inputs, the same answer)
export function fitText(text: string, w: number, h: number, max: number, maxLines = 3): FittedText {
  const key = `${text}|${w}|${h}|${max}|${maxLines}`, hit = fitCache.get(key)
  if (hit) return hit
  if (fitCache.size > 64) fitCache.clear()
  const out = fitTextRaw(text, w, h, max, maxLines)
  fitCache.set(key, out)
  return out
}
function fitTextRaw(text: string, w: number, h: number, max: number, maxLines: number): FittedText {
  const words = text.split(' ')
  let best: FittedText | undefined
  for (let n = 1; n <= maxLines; n++) {
    const lines = breakLines(words, n), longest = Math.max(...lines.map((x) => x.length))
    const size = Math.min(max, h / n, w / Math.max(1, longest * 0.58))
    if (!best || size > best.size + 1e-9) best = { text: lines.join('\n'), size, lines: lines.length }
  }
  return best!
}
/** The words in at most n lines with the shortest longest line (greedy at each candidate width). */
function breakLines(words: string[], n: number): string[] {
  const total = words.join(' ').length
  for (let limit = Math.max(...words.map((x) => x.length)); limit <= total; limit++) {
    const lines: string[] = []
    let cur = ''
    for (const x of words) {
      if (cur && cur.length + 1 + x.length > limit) { lines.push(cur); cur = x } else cur = cur ? `${cur} ${x}` : x
    }
    lines.push(cur)
    if (lines.length <= n) return lines
  }
  return [words.join(' ')]
}

export type MessageMode = 'play' | 'hub' | 'cine' | 'map' | 'fight'
export interface MessageSlot extends FittedText { cx: number; cy: number; /** Room for the text (px). */ maxW: number }

/** Where a toast goes and how it is laid out. Play: the bottom band (desktop and touch). Hub (a village / train / Quests menu open): desktop the bottom band (the menu is clear of it), touch the top band between the buttons (the menu fills down to the bottom, Q331).
 *  Cinematic: inside the top letterbox bar (`barH` px high; on touch between Pause and SKIP). Map: the top, as before. The paused screen has its own rule (src/main.ts toastSlot: under the menu's footer). */
export function messageSlot(l: HudLayout, mode: MessageMode, text: string, barH = 0): MessageSlot {
  const k = l.scale
  const mk = (r: HudRect, max: number): MessageSlot => ({ cx: r.x + r.w / 2, cy: r.y + r.h / 2, maxW: r.w, ...fitText(text, r.w, r.h, max) })
  if (mode === 'map') return { cx: l.safe.x + l.safe.w / 2, cy: 90, maxW: l.safe.w * 0.5, text, size: 34, lines: 1 }
  if (mode === 'cine') {
    const h = Math.max(barH, 28 * k), band = l.cineBand
    return { ...mk({ x: band.x, y: Math.max(0, barH / 2 - h / 2), w: band.w, h }, l.touch ? 20 * k : 30 * k), cy: Math.max(barH / 2, 14 * k) }
  }
  if (mode === 'hub' && l.touch) return mk(l.topBand, 22 * k)
  if (mode === 'fight') return l.touch ? mk(l.fightBand, 20 * k) : messageSlot(l, 'map', text) // (Q525)
  return mk(l.toast, l.size.toast)
}

/** Pavel 2026-11-20: the player's HULL just above the speed bar (same width): a shield icon at the left, the bar, the numbers ("9/12") at the right. `f` = hull / max (0..1). */
export function hullBar(speed: HudRect, hull: number, max: number, k = 1): { back: HudRect; icon: { x: number; y: number; size: number }; track: HudRect; fill: HudRect; text: { x: number; y: number; size: number }; f: number } {
  const f = Math.max(0, Math.min(1, max > 0 ? hull / max : 0)), h = 22 * k, pad = 6 * k
  const back = { x: speed.x, y: speed.y + speed.h * 0.2 - h - 3 * k, w: speed.w, h }
  const icon = { x: back.x + pad + 7 * k, y: back.y + h / 2, size: 15 * k }
  const textW = 38 * k, th = Math.max(4, 6 * k)
  const track = { x: icon.x + 11 * k, y: back.y + h / 2 - th / 2, w: Math.max(4, back.x + back.w - pad - textW - (icon.x + 11 * k)), h: th }
  return { back, icon, track, fill: { ...track, w: track.w * f }, text: { x: back.x + back.w - pad, y: back.y + h / 2, size: 14 * k }, f }
}

/** Q364 (Pavel, 2026-11-16: "replace the speed text indicator with a visual of some kind. let's start with a bar similar to the mobile speed control"): the speed bar in rect `r`
 *  (the HUD's speed rect): a dark backing, a thin track, the fill from the left to the share `speed / top` (0..1, clamped: ludicrous speed just fills it), and the thumb at its end like the
 *  touch lever's. All in screen px; `k` the HUD scale. */
/** Q624: the blue band on the speed bar `b` (speedBar's result) for the speeds lo..hi (m/s) of a speed-gated offer (src/sim/dockFlow.ts speedWindow), on the bar's scale 0..`top`: across the track, a little taller than it (it shows above and below the yellow fill). Clamped to the bar; undefined when the band lies wholly past its end. */
export function speedBand(b: { back: HudRect; track: HudRect }, lo: number, hi: number, top: number, k = 1): HudRect | undefined {
  if (top <= 0 || lo >= top || hi <= lo) return undefined
  const f0 = Math.max(0, lo / top), f1 = Math.min(1, hi / top), h = Math.min(b.back.h - 4 * k, b.track.h + 10 * k)
  return { x: b.track.x + b.track.w * f0, y: b.track.y + b.track.h / 2 - h / 2, w: Math.max(2 * k, b.track.w * (f1 - f0)), h }
}
export function speedBar(r: HudRect, speed: number, top: number, k = 1): { back: HudRect; track: HudRect; fill: HudRect; thumb: HudRect; f: number } {
  const f = Math.max(0, Math.min(1, top > 0 ? speed / top : 0)), pad = 6 * k, th = Math.max(4, 6 * k), tw = Math.max(6, 10 * k)
  const back = { x: r.x, y: r.y + r.h * 0.2, w: r.w, h: r.h * 0.6 }
  const track = { x: back.x + pad, y: back.y + back.h / 2 - th / 2, w: back.w - 2 * pad, h: th }
  const fill = { x: track.x, y: track.y, w: track.w * f, h: th }
  const thumb = { x: track.x + track.w * f - tw / 2, y: back.y + 2 * k, w: tw, h: back.h - 4 * k }
  return { back, track, fill, thumb, f }
}

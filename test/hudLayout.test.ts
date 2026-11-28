import { describe, expect, it } from 'vitest'
import { hullBar, CLOCK_CHARS, desktopScale, fitText, hudLayout, messageSlot, speedLabel, textWidth, type HudLayout, type HudRect } from '../src/sim/hudLayout.ts'
import { touchLayout, type Insets } from '../src/input/touch.ts'
import { villageMenuLayout, TOUCH_TOP_BAND } from '../src/sim/villageMenu.ts'
import { DOCK_TEXT, dockText } from '../src/content/dock.ts'
import { SHOUT_TEXT, shoutText } from '../src/content/shout.ts'
import { TRAIN_TEXT, trainText } from '../src/content/trains.ts'
import { QUEST_TEXT, questText } from '../src/content/quests.ts'
import { waypointHint } from '../src/sim/waypoint.ts'
import { TIME_WORDS } from '../src/content/clock.ts'
it('CLOCK_CHARS is the length of the longest time-of-day word', () => { expect(CLOCK_CHARS).toBe(Math.max(...Object.values(TIME_WORDS).map((t) => t.length))) })
const LONGEST_TIME_WORD = Object.values(TIME_WORDS).sort((a, b) => b.length - a.length)[0]! // (the HUD shows a word like 'Afternoon', not a clock time)

// Q328: the HUD layout, at every target size. Rules (Pavel, 2026-11-15/16): nothing in the CENTRE during play; persistent info in the corners; toasts and prompts on the bottom edge.
const overlap = (a: HudRect, b: HudRect): boolean => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9
const within = (r: HudRect, o: HudRect): boolean => r.x >= o.x - 1e-9 && r.y >= o.y - 1e-9 && r.x + r.w <= o.x + o.w + 1e-9 && r.y + r.h <= o.y + o.h + 1e-9
const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
const NOTCH: Insets = { top: 0, right: 47, bottom: 21, left: 47 } // iPhone landscape
const DESKTOP: [number, number][] = [[1280, 720], [1920, 1080], [1024, 600], [2560, 1440]]
const TOUCH: { w: number; h: number; ins: Insets; dpr: number }[] = [
  { w: 800, h: 330, ins: NONE, dpr: 1 }, { w: 667, h: 375, ins: NOTCH, dpr: 1 }, { w: 844, h: 390, ins: NOTCH, dpr: 1 }, { w: 932, h: 430, ins: NOTCH, dpr: 1 }, { w: 800, h: 330, ins: NONE, dpr: 1.25 },
]
const touchOf = (t: (typeof TOUCH)[number]): { l: HudLayout; tl: ReturnType<typeof touchLayout> } => {
  const s = (v: number): number => v * t.dpr, tl = touchLayout(s(t.w), s(t.h), { top: s(t.ins.top), right: s(t.ins.right), bottom: s(t.ins.bottom), left: s(t.ins.left) }, t.dpr)
  return { l: hudLayout(s(t.w), s(t.h), { touch: tl }), tl }
}

/** Every real player-facing text that can land in the prompt / toast slot, with the longest plausible names filled in. */
const NAME = 'Wanderingsands Harbor'
const REAL_STRINGS: string[] = [
  ...(Object.keys(DOCK_TEXT) as (keyof typeof DOCK_TEXT)[]).map((id) => dockText(id, { village: NAME, count: 12 })),
  ...(Object.keys(SHOUT_TEXT) as (keyof typeof SHOUT_TEXT)[]).map((id) => shoutText(id, { village: NAME, n: 3, speaker: 'Mayor Elizabeth Montgomery' })),
  ...(Object.keys(TRAIN_TEXT) as (keyof typeof TRAIN_TEXT)[]).map((id) => trainText(id, { train: 'the freight train', n: 3, m: 4 })),
  ...(Object.keys(QUEST_TEXT) as (keyof typeof QUEST_TEXT)[]).filter((id) => id.startsWith('toast')).map((id) => questText(id, { village: NAME, n: 3, home: 2, lost: 5, cap: 6 })),
  'Slow down to bring them home', 'Slow down to take them aboard', `Arrived at ${NAME}`, 'Traveller rescued: crew of 12', 'Docks changed for now, but could not be saved', 'Perfect world is on (R3 / J switches it off)', 'Turn the phone sideways',
]
const textsOk = (r: HudRect, min: number, h = r.h): void => {
  for (const t of REAL_STRINGS) {
    const f = fitText(t, r.w, h, 100)
    expect(f.size, t).toBeGreaterThanOrEqual(min)
    for (const line of f.text.split('\n')) expect(textWidth(line.length, f.size), `${t} / ${line}`).toBeLessThanOrEqual(r.w + 1e-6)
    expect(f.lines * f.size, t).toBeLessThanOrEqual(h + 1e-6)
  }
}

/** The elements that stay on screen all play long, by name. */
const parts = (l: HudLayout, minimapOn = true): [string, HudRect][] => [
  ...(minimapOn ? [['minimap', { x: l.minimap.cx - l.minimap.r, y: l.minimap.cy - l.minimap.r, w: 2 * l.minimap.r, h: 2 * l.minimap.r }] as [string, HudRect]] : []),
  ...(l.compass ? [['compass', l.compass] as [string, HudRect]] : []), ['clock', l.clock], ['clockExtra', l.clockExtra], ['status', l.status], ['speed', l.speed], ['waypoint', l.waypoint], ['scene', l.scene], ['prompt', l.prompt], ['toast', l.toast],
]

describe('hudLayout: desktop', () => {
  for (const [w, h] of DESKTOP) {
    const l = hudLayout(w, h), tag = `${w}x${h}`
    it(`no two elements overlap, all inside the screen (${tag})`, () => {
      const list = parts(l)
      for (const [n, r] of list) expect(within(r, l.safe), n).toBe(true)
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(overlap(list[i]![1], list[j]![1]), `${list[i]![0]} / ${list[j]![0]}`).toBe(false)
    })
    it(`nothing sits in the centre during play (${tag})`, () => {
      expect(l.centre).toEqual({ x: 0.25 * w, y: 0.2 * h, w: 0.5 * w, h: 0.6 * h })
      for (const [n, r] of parts(l)) expect(overlap(r, l.centre), n).toBe(false)
    })
    it(`the corners: minimap top left, clock top right, speed bottom right, prompt + toast bottom centre (${tag})`, () => {
      expect(l.minimap.cy).toBeLessThan(h / 4)
      expect(l.minimap.cx < w / 2).toBe(true)
      expect(l.clock.y < h / 2).toBe(true)
      expect(l.clock.x).toBeGreaterThan(w / 2)
      expect(l.speed.x).toBeGreaterThan(w / 2); expect(l.speed.y).toBeGreaterThan(h / 2)
      expect(l.prompt.y).toBeGreaterThanOrEqual(0.8 * h - 1e-9); expect(l.toast.y).toBeGreaterThan(l.prompt.y)
      expect(l.toast.x + l.toast.w / 2).toBeCloseTo(w / 2, 6)
    })
    it(`the longest real strings fit the slots (${tag})`, () => { textsOk(l.toast, 14 * 0.99, l.toast.h); textsOk(l.prompt, 14, l.prompt.h) })
    it(`the clock, the speed and the waypoint line fit (${tag})`, () => {
      expect(textWidth(LONGEST_TIME_WORD.length, l.size.clockTime)).toBeLessThanOrEqual(l.clock.w)
      expect(textWidth('Quality: auto (medium)'.length, l.size.extra)).toBeLessThanOrEqual(l.clockExtra.w)
      expect(textWidth(speedLabel(28).length, l.size.speed)).toBeLessThanOrEqual(l.speed.w)
      expect(fitText(waypointHint({ x: 9000, z: -9000 }, 0, 0), l.waypoint.w, l.waypoint.h, l.size.waypoint).size).toBeGreaterThanOrEqual(14)
    })
  }
  it('Pavel: the HUD scales x k, k = clamp(min(W/1280, H/720), 1, 1.5)', () => {
    expect(desktopScale(1280, 720)).toBe(1); expect(desktopScale(1920, 1080)).toBe(1.5); expect(desktopScale(1024, 600)).toBe(1); expect(desktopScale(2560, 1440)).toBe(1.5)
    expect(hudLayout(1920, 1080).minimap.r).toBeCloseTo(0.13 * 1080, 9) // 140, at most 150
    expect(hudLayout(1920, 1080).size.clockTime).toBeCloseTo(150 * 1.5 / (CLOCK_CHARS * 0.58), 9) // (36 x k, shrunk so the longest word fits the 150 x k box)
  })
  it('Q717 the compass strip is the top centre, above the race line and the debug scene line, inside the free band (never in the centre rectangle)', () => {
    for (const [w, h] of DESKTOP) {
      const l = hudLayout(w, h), c = l.compass!, k = l.scale
      expect(c).toBeDefined(); expect(c.x).toBeCloseTo(0.25 * w, 6); expect(c.w).toBeCloseTo(0.5 * w, 6); expect(c.y).toBeCloseTo(16 * k, 6)
      expect(overlap(c, l.centre)).toBe(false); expect(overlap(c, l.race)).toBe(false); expect(overlap(c, l.scene)).toBe(false); expect(overlap(c, l.clockExtra)).toBe(false)
      expect(c.x).toBeGreaterThanOrEqual(l.minimap.cx + l.minimap.r); expect(c.x + c.w).toBeLessThanOrEqual(l.clock.x)
    }
  })
  it('Q717 the debug scene line sits under the race line (they never overlap, also in a race test scene)', () => {
    for (const [w, h] of DESKTOP) { const l = hudLayout(w, h); expect(overlap(l.scene, l.race)).toBe(false); expect(overlap(l.scene, l.compass!)).toBe(false) }
  })
  it('speed is one line in knots', () => { expect(speedLabel(10)).toBe('19 kn'); expect(speedLabel(0)).toBe('0 kn') })
})

describe('hudLayout: touch', () => {
  for (const t of TOUCH) {
    const tag = `${t.w}x${t.h} insets ${t.ins.left} dpr ${t.dpr}`, { l, tl } = touchOf(t), k = t.dpr
    const widgets = (): [string, HudRect][] => [...Object.entries(tl.buttons), ['lever', tl.lever], ['interact', tl.interact]]
    it(`no overlaps with each other or with a button or the lever, all inside the safe area (${tag})`, () => {
      const list = parts(l)
      for (const [n, r] of list) { expect(within(r, l.safe), n).toBe(true); for (const [wn, w] of widgets()) expect(overlap(r, w), `${n} / ${wn}`).toBe(false) }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(overlap(list[i]![1], list[j]![1]), `${list[i]![0]} / ${list[j]![0]}`).toBe(false)
    })
    it(`Q717 the compass strip is defined, level with the buttons, clear of them and of the minimap, and the race line sits under it inside the button rows (${tag})`, () => {
      const c = l.compass!
      expect(c).toBeDefined(); expect(c.w).toBeGreaterThanOrEqual(140 * k - 1e-6)
      for (const [wn, w] of widgets()) { expect(overlap(c, w), `compass / ${wn}`).toBe(false); expect(overlap(l.race, w), `race / ${wn}`).toBe(false) }
      expect(overlap(c, l.race)).toBe(false); expect(l.race.y).toBeGreaterThanOrEqual(c.y + c.h - 1e-6)
      expect(c.x).toBeGreaterThanOrEqual(l.minimap.cx + l.minimap.r - 1e-6)
      expect(c.y).toBeGreaterThanOrEqual(l.safe.y); expect(l.race.y + l.race.h).toBeLessThanOrEqual(tl.buttons.pause!.y + tl.buttons.pause!.h + 1e-6)
    })
    it(`Q717 with the compass strip off the race line keeps its old place in the top band, and so it does when the strip does not fit (${tag})`, () => {
      const off = hudLayout(t.w * t.dpr, t.h * t.dpr, { touch: tl, compass: false })
      expect(off.compass).toBeUndefined(); expect(off.race.y).toBeCloseTo(TOUCH_TOP_BAND * k / 2 - 14 * k, 6); expect(off.race).toEqual(off.topBand)
      expect(l.race.y).toBeGreaterThan(off.race.y)
      const narrow = hudLayout(t.w * t.dpr, t.h * t.dpr, { touch: { ...tl, minimap: { ...tl.minimap, w: tl.minimap.w + 1000 } } })
      expect(narrow.compass).toBeUndefined(); expect(narrow.race).toEqual(narrow.topBand)
    })
    it(`nothing in the centre rectangle (${tag})`, () => {
      expect(l.centre.x).toBeCloseTo(l.safe.x + 0.3 * l.safe.w, 6); expect(l.centre.w).toBeCloseTo(0.4 * l.safe.w, 6)
      expect(l.centre.y + l.centre.h).toBeCloseTo(l.safe.y + 0.8 * l.safe.h, 6)
      for (const [n, r] of parts(l)) expect(overlap(r, l.centre), n).toBe(false)
      for (const [n, r] of widgets()) expect(overlap(r, l.centre), n).toBe(false)
    })
    it(`the left column is minimap, clock, status, waypoint, scene from the top; the clock is under the minimap (${tag})`, () => {
      expect(l.minimap.cy - l.minimap.r).toBeGreaterThanOrEqual(l.safe.y + 12 * k - 1e-6); expect(l.minimap.cx - l.minimap.r).toBeLessThan(l.safe.x + 0.3 * l.safe.w) // (beside Pause, or under it on a narrow screen)
      expect(l.clock.y).toBeGreaterThanOrEqual(l.minimap.cy + l.minimap.r)
      expect(l.status.y).toBeGreaterThanOrEqual(l.clock.y + l.clock.h); expect(l.waypoint.y).toBeGreaterThanOrEqual(l.status.y + l.status.h); expect(l.scene.y).toBeGreaterThanOrEqual(l.waypoint.y + l.waypoint.h)
    })
    it(`the longest real strings fit the bottom band in two lines at 10 px or more (${tag})`, () => { textsOk(l.toast, 10 * k * 0.99, l.toast.h); textsOk(l.prompt, 10 * k * 0.99, l.prompt.h) })
    it(`time, phase word, knots and the waypoint line fit (${tag})`, () => {
      expect(textWidth(LONGEST_TIME_WORD.length, l.size.clockTime)).toBeLessThanOrEqual(l.clock.w)
      expect(textWidth('dawn'.length, l.size.clockPhase)).toBeLessThanOrEqual(l.clock.w)
      expect(textWidth(speedLabel(28).length, l.size.speed)).toBeLessThanOrEqual(l.speed.w)
      expect(fitText(waypointHint({ x: 9000, z: -9000 }, 0, 0), l.waypoint.w, l.waypoint.h, l.size.waypoint).size).toBeGreaterThanOrEqual(10 * k)
    })
    it(`the bottom band sits between the steer zone's edge and the speed readout (${tag})`, () => {
      expect(l.toast.x).toBeGreaterThanOrEqual(tl.steerZone.x); expect(l.toast.x + l.toast.w).toBeLessThanOrEqual(l.speed.x)
      expect(overlap(l.toast, tl.lever)).toBe(false)
    })
  }
})

describe('messageSlot: modes', () => {
  const t = touchOf(TOUCH[2]!), d = hudLayout(1280, 720)
  const rectOf = (s: ReturnType<typeof messageSlot>, h: number): HudRect => ({ x: s.cx - s.maxW / 2, y: s.cy - h / 2, w: s.maxW, h })
  it('play: the bottom band on both (never the centre)', () => {
    for (const l of [d, t.l]) { const s = messageSlot(l, 'play', 'Arrived at Anywhere'); expect(overlap(rectOf(s, s.size * s.lines), l.centre)).toBe(false); expect(s.cy).toBeGreaterThan(l.safe.y + l.safe.h * 0.8) }
  })
  it('hub (a village / train / Quests menu): touch top band above every menu row; desktop bottom band below the menu', () => {
    for (const [w, h] of [[800, 330], [844, 390], [667, 375]] as [number, number][]) {
      const tt = touchOf({ w, h, ins: w === 800 ? NONE : NOTCH, dpr: 1 }), s = messageSlot(tt.l, 'hub', 'Traveller is home: Wanderingsands Harbor 3/5')
      for (const rows of [1, 4, 6, 8]) { const m = villageMenuLayout(w, h, rows, true, 1, false, tt.l.safe); expect(s.cy + s.size * s.lines / 2, `${w}x${h} ${rows} rows`).toBeLessThanOrEqual(m.y + 1e-6) }
      expect(s.cy).toBeLessThanOrEqual(TOUCH_TOP_BAND)
    }
    for (const [w, h] of [[1280, 720], [1920, 1080]] as [number, number][]) {
      const l = hudLayout(w, h), s = messageSlot(l, 'hub', 'Arrived at Wanderingsands Harbor')
      for (const rows of [1, 4, 6, 8]) { const m = villageMenuLayout(w, h, rows, false, 1); expect(s.cy - s.size * s.lines / 2, `${w}x${h} ${rows} rows`).toBeGreaterThanOrEqual(m.y + m.h) }
    }
  })
  it('cinematic: inside the top letterbox bar, clear of the caption and Skip hint (bottom bar) and, on touch, of Pause and SKIP', () => {
    for (const [l, H] of [[d, 720], [t.l, 390]] as [HudLayout, number][]) {
      const barH = 0.11 * H, s = messageSlot(l, 'cine', 'Arrived at Anywhere', barH)
      expect(s.cy + s.size * s.lines / 2).toBeLessThanOrEqual(Math.max(barH, 28 * l.scale) + 1e-6); expect(s.cy).toBeLessThan(H / 2)
    }
    const s = messageSlot(t.l, 'cine', 'Arrived at Anywhere', 0.11 * 390), box = rectOf(s, s.size * s.lines)
    expect(overlap(box, t.tl.buttons.pause)).toBe(false); expect(overlap(box, t.tl.buttons.map)).toBe(false)
  })
  it('map: the top, as before, clear of the touch X / WP / LEGEND buttons', () => {
    const s = messageSlot(t.l, 'map', 'Legend: ground colours'), box = rectOf(s, s.size)
    for (const r of [t.tl.mapClose, t.tl.waypoint, t.tl.legend]) expect(overlap(box, r)).toBe(false)
  })
  it('fitText: one line when it fits, wrapped when not, never the line count that makes the font smaller', () => {
    expect(fitText('Docks', 400, 30, 30).lines).toBe(1)
    const f = fitText(DOCK_TEXT.noPath, 300, 26, 20); expect(f.lines).toBe(2); expect(f.text.split('\n').join(' ')).toBe(DOCK_TEXT.noPath)
  })
})

import { speedBar } from '../src/sim/hudLayout.ts'
describe('Q364 the speed bar', () => {
  const r = { x: 100, y: 200, w: 150, h: 44 }
  it('fills from the left in proportion to the speed, clamped to the rect; empty at rest, full at or above the top speed', () => {
    expect(speedBar(r, 0, 28).fill.w).toBe(0)
    const half = speedBar(r, 14, 28), full = speedBar(r, 90, 28)
    expect(half.fill.w).toBeCloseTo(half.track.w / 2, 6)
    expect(full.fill.w).toBeCloseTo(full.track.w, 6)
    for (const b of [half, full]) for (const q of [b.back, b.track, b.fill]) { expect(q.x).toBeGreaterThanOrEqual(r.x - 0.01); expect(q.x + q.w).toBeLessThanOrEqual(r.x + r.w + 0.01); expect(q.y).toBeGreaterThanOrEqual(r.y); expect(q.y + q.h).toBeLessThanOrEqual(r.y + r.h) }
  })
})

describe('the hull bar above the speed bar (Pavel 2026-11-20)', () => {
  it('sits right above the speed bar, as wide, its parts inside it; the fill follows hull / max', () => {
    const speed = { x: 1100, y: 660, w: 150, h: 44 }, h = hullBar(speed, 9, 12, 1)
    expect(h.back.x).toBe(speed.x); expect(h.back.w).toBe(speed.w); expect(h.back.y + h.back.h).toBeLessThanOrEqual(speed.y + speed.h * 0.2)
    expect(h.track.x).toBeGreaterThan(h.icon.x); expect(h.track.x + h.track.w).toBeLessThan(h.text.x); expect(h.track.w).toBeGreaterThan(0)
    expect(h.f).toBeCloseTo(0.75); expect(h.fill.w).toBeCloseTo(h.track.w * 0.75)
    expect(hullBar(speed, 0, 12).fill.w).toBe(0); expect(hullBar(speed, 5, 0).f).toBe(0)
  })
})

// Q525: a fight's toast on touch goes into the top band between the minimap and the first button there: it covers no button, the minimap or the clock.
describe('the fight toast on touch', () => {
  for (const t of TOUCH) {
    it(`${t.w}x${t.h} @${t.dpr}: the slot clears every button and the minimap and the toast fits in it`, () => {
      const { l, tl } = touchOf(t), text = 'They hit your hull hard -5 (12 → 7)', sl = messageSlot(l, 'fight', text)
      const mm: HudRect = { x: l.minimap.cx - l.minimap.r, y: l.minimap.cy - l.minimap.r, w: 2 * l.minimap.r, h: 2 * l.minimap.r }
      const box: HudRect = { x: sl.cx - sl.maxW / 2, y: sl.cy - (sl.lines * sl.size) / 2, w: sl.maxW, h: sl.lines * sl.size }
      for (const [name, b] of Object.entries(tl.buttons)) expect(overlap(box, b), name).toBe(false)
      expect(overlap(box, mm)).toBe(false)
      expect(textWidth(text.length, sl.size) / sl.lines).toBeLessThanOrEqual(sl.maxW * 1.15)
      expect(box.y).toBeGreaterThanOrEqual(l.safe.y - 1e-9)
    })
  }
  it('desktop: the same spot as the map\'s', () => { const l = hudLayout(1280, 720); expect(messageSlot(l, 'fight', 'x')).toEqual(messageSlot(l, 'map', 'x')) })
})

import { speedBand } from '../src/sim/hudLayout.ts'
import { speedWindow } from '../src/sim/dockFlow.ts'
import { TUNING } from '../src/sim/tuning.ts'
describe('Q624: the speed window on the speedometer', () => {
  it('speedWindow: each speed-gated offer gives the speeds that satisfy it; offers with no speed condition give none', () => {
    const slow = { lo: 0, hi: TUNING.dock.offerSpeed }
    expect(speedWindow({ kind: 'dock', state: 'tooFast' })).toEqual(slow)
    expect(speedWindow({ kind: 'dock', state: 'ok' })).toEqual(slow)
    expect(speedWindow({ kind: 'dock', state: 'taken' })).toEqual(slow) // (getting in line, Q365)
    expect(speedWindow({ kind: 'dock', state: 'busy' })).toBeUndefined()
    expect(speedWindow({ kind: 'dock', state: 'noPath' })).toBeUndefined()
    expect(speedWindow({ kind: 'shout', state: 'tooFast' })).toEqual(slow)
    expect(speedWindow({ kind: 'board', state: 'tooFast' })).toEqual({ lo: 0, hi: TUNING.stranded.pickupSpeed })
    expect(speedWindow({ kind: 'land', state: 'ok', count: 1 })).toEqual({ lo: 0, hi: TUNING.stranded.pickupSpeed })
    expect(speedWindow({ kind: 'dig', state: 'tooFast' })).toEqual({ lo: 0, hi: TUNING.finds.offerSpeed })
    expect(speedWindow({ kind: 'search', state: 'ok' })).toEqual({ lo: 0, hi: TUNING.finds.offerSpeed })
    expect(speedWindow({ kind: 'shout', state: 'ok' })).toEqual(slow)
    const c = TUNING.trains.cruise, m = TUNING.trainDock.matchSpeed
    for (const st of ['ok', 'match', 'side'] as const) expect(speedWindow({ kind: 'train', state: st })).toEqual({ lo: c - m, hi: c + m })
    expect(speedWindow({ kind: 'train', state: 'busy' })).toBeUndefined() // (catching up needs no speed)
    expect(speedWindow({ kind: 'wreck', state: 'ok' })).toBeUndefined()
    expect(speedWindow(undefined)).toBeUndefined()
  })
  it('speedBand: the band covers lo..hi on the bar\'s 0..top scale, taller than the track, clamped to it', () => {
    const r = { x: 100, y: 50, w: 150, h: 44 }, b = speedBar(r, 3, 20)
    const s = speedBand(b, 0, 5, 20)!
    expect(s.x).toBeCloseTo(b.track.x); expect(s.w).toBeCloseTo(b.track.w / 4)
    expect(s.h).toBeGreaterThan(b.track.h); expect(s.y).toBeGreaterThanOrEqual(b.back.y); expect(s.y + s.h).toBeLessThanOrEqual(b.back.y + b.back.h)
    const t = speedBand(b, 10, 30, 20)! // (a train faster than this vessel's top: clamped at the end)
    expect(t.x).toBeCloseTo(b.track.x + b.track.w / 2); expect(t.x + t.w).toBeCloseTo(b.track.x + b.track.w)
    expect(speedBand(b, 25, 30, 20)).toBeUndefined()
  })
})

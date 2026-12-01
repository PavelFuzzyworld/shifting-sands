// Q772 S5: the ending after the pirate base falls (src/sim/baseEnding.ts, src/sim/creditsLayout.ts, the story flag, the wiring in src/main.ts).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ENDING_PHASES, blastPlan, endCardAlpha, endingLength, endingOn, endingPending, endingPiano, endingPose, fallStagger, glidePose, newEnding, newEndingCtx, nextPhase, orbitPose, phaseLength, phaseU, savesEnding, stepEnding, tourPath, type BaseEnding } from '../src/sim/baseEnding.ts'
import { CREDITS_SCALE, creditsOf, creditsTop, layoutCredits } from '../src/sim/creditsLayout.ts'
import { decodeStory, encodeStory } from '../src/sim/story.ts'
import { ABOUT_SECTIONS } from '../src/content/about.ts'
import { ENDING_TEXT } from '../src/content/ending.ts'
import { endingWorldRuns, captionWindow, creditsU, tourCaptionAt, tourFraction, tourHeights } from '../src/sim/baseEnding.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { getLighthouses } from '../src/sim/lighthouses.ts'
import { basePieces, fallenPose } from '../src/sim/baseLayout.ts'
import { newFalls, startFall, stepFalls, FALL } from '../src/sim/pieceFall.ts'

const run = (e: BaseEnding, secs: number, skipAt: number[] = []): string[] => {
  const entered: string[] = []
  for (let i = 0; i < Math.round(secs * 60); i++) { const p = stepEnding(e, 1 / 60, skipAt.includes(i)); if (p) entered.push(p) }
  return entered
}
const TAU = Math.PI * 2
const FROM = { x: -300, y: 4, z: 420, yaw: 0.6, pitch: 0.4, distance: 30 }

describe('the phases', () => {
  it('fall -> calm -> tour -> home -> free, each as long as TUNING.ending says, free play never ends', () => {
    expect(ENDING_PHASES).toEqual(['fall', 'calm', 'tour', 'home', 'free'])
    const e = newEnding()
    expect(run(e, endingLength() + 1)).toEqual(['calm', 'tour', 'home', 'free'])
    expect(e.phase).toBe('free'); expect(phaseLength('free')).toBe(Infinity)
    expect(stepEnding(e, 100, true)).toBeUndefined()
    expect(endingLength()).toBeCloseTo(TUNING.ending.fall + TUNING.ending.calm + TUNING.ending.tour + TUNING.ending.home, 9)
    expect(nextPhase('free')).toBe('free')
  })
  it('the collapse is short (about 7 s) and the flight is longer than the usual cinematic cap on purpose', () => {
    expect(TUNING.ending.fall).toBeGreaterThanOrEqual(6); expect(TUNING.ending.fall).toBeLessThanOrEqual(8)
    expect(TUNING.ending.tour).toBeGreaterThan(TUNING.cine.max)
  })
  it('Skip goes to the next phase, but not in the first skipGuard seconds (a press left over from the fight)', () => {
    const e = newEnding()
    expect(run(e, 0.5, [10])).toEqual([]); expect(e.phase).toBe('fall')
    expect(run(e, 1, [30])).toEqual(['calm']) // (t = 0.5 + 0.5 s: past the guard)
    expect(run(e, 0.2, [0])).toEqual(['tour']); expect(run(e, 0.2, [0])).toEqual(['home']); expect(run(e, 0.2, [0])).toEqual(['free'])
  })
  it('starting at a later phase counts the time before it (the guard is over)', () => {
    const e = newEnding('tour'); expect(e.total).toBeCloseTo(TUNING.ending.fall + TUNING.ending.calm, 9)
    expect(run(e, 0.1, [0])).toEqual(['home'])
  })
  it('the bars and the piano: on during the ending, the piano only for the tour', () => {
    expect(endingOn(undefined)).toBe(false)
    for (const p of ENDING_PHASES) { const e = newEnding(p); expect(endingOn(e)).toBe(p !== 'free'); expect(endingPiano(e)).toBe(p === 'tour') }
  })
  it('phaseU runs 0..1 through a phase', () => {
    const e = newEnding('tour'); expect(phaseU(e)).toBe(0); run(e, TUNING.ending.tour / 2); expect(phaseU(e)).toBeCloseTo(0.5, 1); expect(phaseU(newEnding('free'))).toBe(1)
  })
})

describe('the reload rule and the story flag', () => {
  it('base destroyed and the ending unfinished = play it again (the base shown standing); a finished ending never replays; nothing destroyed = nothing', () => {
    expect(endingPending({ baseDestroyed: true })).toBe(true)
    expect(endingPending({ baseDestroyed: true, ending: true })).toBe(false)
    expect(endingPending({})).toBe(false); expect(endingPending({ ending: true })).toBe(false)
  })
  it('the flag is saved on entering home (by time or by Skip past the credits) and never before', () => {
    expect(ENDING_PHASES.filter((p) => savesEnding(p))).toEqual(['home', 'free'])
  })
  it('the story flag round-trips and is absent in older saves', () => {
    const f = { intro: true, baseDestroyed: true, ending: true }
    expect(decodeStory(encodeStory(f))).toEqual(f)
    expect(decodeStory(encodeStory({ intro: true, baseDestroyed: true }))?.ending).toBeUndefined()
    expect(encodeStory({ intro: true })).not.toContain('ending')
  })
})

describe('the explosions and the stagger', () => {
  it('blastPlan: n blasts over the fall, the first early and the last big at the keep', () => {
    const keep = { x: 0, z: 0 }, towers = [{ x: 10, z: 0 }, { x: -10, z: 0 }, { x: 0, z: 10 }, { x: 0, z: -10 }], b = blastPlan(keep, towers)
    expect(b).toHaveLength(TUNING.ending.explosions)
    expect(b[0]!.at).toBe(0); expect(b.at(-1)!.at).toBeLessThan(TUNING.ending.fall)
    expect(b.at(-1)).toMatchObject({ x: 0, z: 0 }); expect(b.at(-1)!.size).toBe(Math.max(...b.map((x) => x.size)))
    expect(b.map((x) => x.at)).toEqual([...b.map((x) => x.at)].sort((p, q) => p - q))
    expect(b.some((x) => x.x !== 0 || x.z !== 0)).toBe(true) // (the towers blow too)
    expect(blastPlan(keep, [], 3)).toHaveLength(3) // (a base with no gun towers: all at the keep)
  })
  it('fallStagger spreads the starts evenly over fallSpread, so every piece has landed within the fall', () => {
    expect(fallStagger(0, 55)).toBe(0); expect(fallStagger(54, 55)).toBeCloseTo(TUNING.ending.fallSpread, 9); expect(fallStagger(0, 1)).toBe(0)
    expect(TUNING.ending.fallSpread + 1.1 + 0.5).toBeLessThanOrEqual(TUNING.ending.fall) // (FALL.time 1.1 s: the last piece lands before the calm)
  })
})

describe('the camera', () => {
  const w = getWorld(1), stops = [...w.villages.map((v) => ({ x: v.village.cx, z: v.village.cz })), ...getLighthouses(1).map((l) => ({ x: l.x, z: l.z }))]
  const base = { x: -372, y: 8, z: 478 }, ground = (): number => 5
  it('the tour path leaves the base, passes every village and both lighthouses once and comes back to the base', () => {
    const { path, cum } = tourPath(base, stops)
    expect(path[0]).toEqual([base.x, base.z]); expect(path.at(-1)).toEqual([base.x, base.z])
    for (const s of stops) expect(path.some((p) => Math.hypot(p[0] - s.x, p[1] - s.z) < 1e-6), 'the curve passes through every stop').toBe(true)
    expect(getLighthouses(1).length).toBeGreaterThanOrEqual(2); expect(w.villages.length).toBeGreaterThan(3)
    expect(cum[0]).toBe(0); expect(cum.at(-1)!).toBeGreaterThan(1000)
    // the loop goes ROUND the world once (not criss-crossing): the path's length is at most about the perimeter of the stops' hull plus the way to and from the base
    expect(cum.at(-1)!).toBeLessThan(TUNING.world.size * 4)
    expect(tourPath(base, []).path.length).toBeGreaterThanOrEqual(2)
  })
  it('the orbit flies in from the player\'s view, then circles the base; the glide is eased out of the orbit and keeps its height over the ground', () => {
    const c = newEndingCtx(base, FROM, stops)
    expect(orbitPose(c, 0)).toMatchObject({ x: FROM.x, z: FROM.z, yaw: FROM.yaw })
    const o = orbitPose(c, TUNING.ending.flyIn + 1); expect(o.x).toBe(base.x); expect(o.z).toBe(base.z)
    const a = orbitPose(c, 3), b = orbitPose(c, 6); expect(Math.abs(b.yaw - a.yaw)).toBeGreaterThan(0.05)
    const e = newEnding('tour')
    expect(endingPose(e, c, ground)).toMatchObject({ x: expect.closeTo(orbitPose(c, TUNING.ending.fall + TUNING.ending.calm).x, 3) })
    run(e, TUNING.ending.tour * 0.5)
    const g = endingPose(e, c, ground); expect(g.y).toBeCloseTo(5 + TUNING.ending.tourUp, 6); expect(g.pitch).toBe(TUNING.ending.tourPitch)
    expect(glidePose(c, 1, ground)).toMatchObject({ x: base.x, z: base.z })
  })
  it('home flies from where the glide was left to the player\'s view; free play is the player\'s view', () => {
    const c = newEndingCtx(base, FROM, stops), e = newEnding('home'), left = { ...FROM, x: 400, z: -300, y: 80 }
    expect(endingPose(e, c, ground, left)).toMatchObject({ x: 400, z: -300 })
    run(e, TUNING.ending.home - 0.001); expect(endingPose(e, c, ground, left).x).toBeCloseTo(FROM.x, 0)
    expect(endingPose(newEnding('free'), c, ground)).toMatchObject({ x: FROM.x, z: FROM.z, yaw: FROM.yaw })
  })
  it('the end card fades in and out over the flight home only', () => {
    const e = newEnding('home'); expect(endCardAlpha(e)).toBe(0)
    run(e, TUNING.ending.home / 2); expect(endCardAlpha(e)).toBe(1)
    run(e, TUNING.ending.home / 2 - 0.1); expect(endCardAlpha(e)).toBeLessThan(0.5)
    expect(endCardAlpha(newEnding('tour'))).toBe(0)
  })
})

describe('the credits', () => {
  it('are the About tab\'s sections without the version and web-address lines, then the thanks line', () => {
    const blocks = creditsOf(ABOUT_SECTIONS, ENDING_TEXT.thanks)
    const all = blocks.flatMap((b) => [b.title, ...b.lines]).join('\n')
    expect(all).not.toMatch(/\{version\}|\{build\}|https?:\/\//); expect(all).not.toMatch(/Version /)
    expect(all).toContain('Pavel Safronov'); expect(all).toContain('Kenney')
    expect(blocks.at(-1)).toEqual({ title: ENDING_TEXT.thanks, lines: [] }); expect(ENDING_TEXT.thanks).toMatch(/Thanks for playing/i)
    expect(blocks[0]!.title).toBe(ABOUT_SECTIONS[0]!.title)
    expect(creditsOf([{ title: '', lines: ['https://x.y'] }], 't')).toEqual([{ title: 't', lines: [] }])
  })
  it('layout wraps every line to the width, keeps the order and returns the height; the roll runs from below the screen to above it', () => {
    const blocks = creditsOf(ABOUT_SECTIONS, ENDING_TEXT.thanks), measure = (t: string, s: number): number => t.length * s * 0.5
    const L = layoutCredits(blocks, { maxW: 500, size: 20, measure })
    for (const r of L.rows) expect(measure(r.text, 20 * (r.kind === 'line' ? 1 : r.kind === 'title' ? CREDITS_SCALE.title : CREDITS_SCALE.thanks)), r.text).toBeLessThanOrEqual(500)
    expect(L.rows.length).toBeGreaterThan(blocks.length); expect(L.rows.at(-1)!.kind).toBe('thanks')
    expect(L.rows.map((r) => r.y)).toEqual([...L.rows.map((r) => r.y)].sort((a, b) => a - b))
    expect(L.height).toBeGreaterThan(L.rows.at(-1)!.y)
    // a narrower text wraps to more rows and is taller
    expect(layoutCredits(blocks, { maxW: 300, size: 20, measure }).height).toBeGreaterThan(L.height)
    expect(creditsTop(0, 720, L.height)).toBe(720); expect(creditsTop(1, 720, L.height)).toBe(-L.height); expect(creditsTop(2, 720, 100)).toBe(-100)
    // with the last row's middle given, the roll ends with that row in the middle of the screen (Thanks for playing stays up)
    expect(creditsTop(1, 720, L.height, L.rows.at(-1)!.y) + L.rows.at(-1)!.y).toBeCloseTo(360, 6); expect(creditsTop(0, 720, L.height, 50)).toBe(720)
    expect(TUNING.ending.tour).toBeGreaterThanOrEqual(240); expect(TUNING.ending.creditsWidth).toBeCloseTo(0.4, 6); expect(TUNING.ending.creditsRight).toBeGreaterThan(0); expect(TUNING.ending.creditsRollEnd).toBeLessThan(1) // (Pavel 2026-11-30: slower, one column on the right)
  })
  it('the tour opens with its captions one after the other, each fading in, holding and out, then a gap; the credits start after them and fill the rest', () => {
    const T = ENDING_TEXT.tour, K = TUNING.ending, per = K.captionIn + K.captionHold + K.captionOut
    expect(T.length).toBeGreaterThanOrEqual(1); expect(T.join()).not.toMatch(/south-west is open/i) // (Pavel 2026-11-30: that caption is gone)
    expect(captionWindow(T.length)).toBeCloseTo(T.length * per + K.captionGap, 9)
    expect(tourCaptionAt(0, T)!.alpha).toBe(0); expect(tourCaptionAt(K.captionIn + 1, T)).toMatchObject({ text: T[0], alpha: 1 })
    expect(tourCaptionAt(per - 0.1, T)!.alpha).toBeLessThan(0.2)
    expect(tourCaptionAt(per + K.captionIn + 1, T)?.text).toBe(T[1])
    expect(tourCaptionAt(T.length * per + 0.1, T)).toBeUndefined() // (the gap: nothing)
    for (let t = captionWindow(T.length); t <= K.tour; t += 3) expect(tourCaptionAt(t, T), 'no caption while the credits roll').toBeUndefined()
    expect(creditsU(0, T.length)).toBe(0); expect(creditsU(captionWindow(T.length) - 0.01, T.length)).toBe(0); expect(creditsU(K.tour, T.length)).toBe(1)
    expect(creditsU((captionWindow(T.length) + K.tour) / 2, T.length)).toBeCloseTo(0.5, 6)
  })
})

describe('main.ts wiring (static)', () => {
  const main = readFileSync('src/main.ts', 'utf8')
  it('the ending is a cinematic and a kinematic scene: anyCine and shipKin hold it, the bars are in while it runs, nothing else starts under it', () => {
    expect(main).toMatch(/const anyCine = \(\): boolean => [^\n]*!!sight \|\| !!endingRun( \|\| !!openingRun)?\n/)
    expect(main).toMatch(/const shipKin = [^\n]*!!sight \|\| !!endingRun/)
    expect(main).toContain('introBars = stepBars(introBars, !!tour || !!sight || endingOn(endingRun?.e) || openingOn(openingRun?.o), 1 / 60)')
    expect(main).toContain('else if (endingRun) stepEndingRun(act.skipCinematic)')
    expect(main).toContain('if (!tour && !sight && !endingRun && !openingRun) updateSights()')
  })
  it('a win starts it with the pieces that already lay; a reload with the flag unset waits for a quiet moment and plays it from the collapse', () => {
    expect(main).toMatch(/const had = new Set\(baseState\.fallen\)[^\n]*\n[^\n]*\n\s*finishBaseFall\(\)\n\s*endBattle\(\)[^\n]*\n\s*saveRunNow\(\)\n\s*if \(!startBaseEnding\(had\)\) endingWant = 'fall'/)
    expect(main).toMatch(/else if \(endingOpen\(\) && baseView\) endingWant = 'fall'/)
    expect(main).toContain('else if (endingWant && endingFree()) { const had = endingHad ?? new Set(baseState.fallen); endingHad = undefined; startBaseEnding(had, endingWant) }')
    expect(main).toMatch(/function endingOpen\(\): boolean \{ return !SCENE && !UTOPIA && baseDown\(storyFlags\) && endingPending\(storyFlags\) \}/)
    // the standing base and the storm wait for the ending while it is open
    expect(main).toContain('regionLevel(endingOpen() ? { ...storyFlags, baseDestroyed: undefined } : storyFlags,')
    expect(main).toContain('(baseDown(storyFlags) && !SCENE && !endingOpen()) || sceneBaseDown ? \'all\' : baseState.fallen')
    expect(main).toContain('if (down && (endingOpen() || endingRun || endingWant)) return')
    expect(main).toContain('regionLevel(endingPending(savedStory) ? { ...savedStory, baseDestroyed: undefined } : savedStory,') // (the load: the storm is back for the replay)
  })
  it('the flag is saved on entering home / free (savesEnding) and never earlier; the story flag baseDestroyed stays saved first', () => {
    expect(main).toContain('if (savesEnding(p) && !SCENE && persistent) { storyFlags = { ...storyFlags, ending: true }; saveStoryNow() }')
    const fell = main.slice(main.indexOf('function finishBaseFall(): void'), main.indexOf('function startBaseEnding('))
    expect(fell).toContain('setBaseFlag(true)'); expect(fell).not.toContain('ending: true')
  })
  it('the camera is the ending\'s: no occlusion pull-in, the world streams in round it in the flight, the credits are drawn under the bars', () => {
    expect(main).toMatch(/if \(!endingRun && !openingRun && occludeCamera\(/)
    expect(main).toContain('streamFocus = e.phase === \'tour\' || e.phase === \'home\' ? { x: p.x, z: p.z } : undefined')
    expect(main).toContain('wantFocus({ stream: streamFocus,'); expect(main).toContain('planChunks(chunks, anchorsNow(),') // (Q818: the flight is the far view anchor's first priority; the ship's area stays loaded)
    expect(main.indexOf("endingRun?.e.phase === 'tour' && !pause.map && !pause.paused) drawCredits(")).toBeLessThan(main.indexOf('drawLetterbox(W, H, bars)'))
  })
  it('the credits play on the piano; the dev routes and the spike hooks exist', () => {
    expect(main).toContain("audio.setMusicArea(endingPiano(endingRun?.e) ? 'piano' : heard)")
    expect(main).toContain('if (act.playEnding) devPlayEnding()')
    for (const h of ['startBaseEnding: (phase', 'endingPhase: ()', 'endingFlags: ()', 'playEnding: () => devPlayEnding()']) expect(main).toContain(h)
    expect(main).toMatch(/function setBaseFlag\(on: boolean\): void \{\n  storyFlags = \{ \.\.\.storyFlags, baseDestroyed: on \|\| undefined, \.\.\.\(on \? \{\} : \{ ending: undefined \}\) \}/)
  })
  it('the later stages of the story are the existing Q794 rules: with baseDestroyed set the named and line ships are not loaded, the pair stays', () => {
    expect(main).toContain('const baseGone = !sc && !!world && persistent && !!loadStory(world.seed)?.baseDestroyed')
    expect(main).toContain('if (baseDown(storyFlags) && !isAfterBand(q.id)) continue')
  })
})

describe('review fixes', () => {
  const main = readFileSync('src/main.ts', 'utf8')
  it('the collapse of the real base: every piece lands before the calm phase (fallStagger, fallMax, FALL.time)', () => {
    const pieces = basePieces(1), F = newFalls(), ids = pieces.map((q) => q.id).sort((a, b) => pieces[b]!.y - pieces[a]!.y || a - b)
    expect(pieces.length).toBeGreaterThan(40)
    ids.forEach((id, k) => { const p = pieces[id]!; startFall(F, id, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, tilt: 0 }, fallenPose(1, id)!, fallStagger(k, ids.length)) })
    const landed = new Set<number>(); let t = 0, peak = 0
    while (landed.size < ids.length && t < 20) { const r = stepFalls(F, 1 / 60, TUNING.ending.fallMax); t += 1 / 60; peak = Math.max(peak, F.active.length); for (const l of r.landed) landed.add(l.id) }
    expect(landed.size).toBe(ids.length); expect(t).toBeLessThan(TUNING.ending.fall); expect(peak).toBeLessThanOrEqual(TUNING.ending.fallMax)
    expect(TUNING.ending.fallMax).toBeGreaterThan(FALL.max)
  })
  it('scenes: the ruined base does not fire and is not solid (sceneBaseDown), also once the scene ending has begun', () => {
    expect(main).toContain('&& !(baseDown(storyFlags) && !SCENE) && !sceneBaseDown')
    expect(main).toContain('const down = (baseDown(storyFlags) && !SCENE) || sceneBaseDown')
    expect(main).toContain('sceneBaseDown = !!SCENE?.base?.ruins')
    expect(main).toContain('if (SCENE) { sceneBaseDown = true; endingWant = undefined }')
    expect(main).toMatch(/function endEnding\(\): void \{[\s\S]{0,300}if \(SCENE\) \{ baseView\?\.setFallen\('all'\); applyBase\(\) \}/)
  })
  it('applyBase leaves the picture to a running or waiting ending (no pop in a world that saves nothing); the ending starts from the damage as it was', () => {
    expect(main).toContain('if (down && (endingOpen() || endingRun || endingWant)) return')
    expect(main).toContain("endingWant = 'fall' // (set before the flag")
    expect(main).toContain("baseView.setFallen(phase === 'fall' ? [...had] : 'all')")
  })
  it('the late-finish restart keeps the pieces that lay; endingFree asks tourWant !== undefined; the toggle drops a waiting ending', () => {
    expect(main).toContain("{ const had = new Set(baseState.fallen); endingWant = 'fall'; finishBaseFall(); endingHad = had }")
    expect(main).toContain('endingHad ?? new Set(baseState.fallen)')
    expect(main).toContain('tourWant === undefined && !introPending')
    expect(main).toMatch(/function setBaseDestroyed[\s\S]{0,500}\n  endingWant = undefined/)
  })
  it('polish: Skip in the flight home goes to its end, toasts are dropped during the ending, chunk builds are capped, the Log line is added once', () => {
    expect(main).toContain("if (skip && e.phase === 'home'")
    expect(main).toContain('if (endingOn(endingRun?.e) || openingOn(openingRun?.o)) return')
    expect(main).toContain('if (!m.solid && far++ >= TUNING.viewFocus.chunksPerFrame) break') // (Q818: far chunks are capped a frame)
    expect(main).toContain("if (!eventLog.some((e) => e.kind === 'baseDown')) addEvent(")
    expect(main).toContain('storms.regionDieFrom = undefined; applyRegionLevel()')
    expect(main).toContain('function killStorm(): void { liftRegion(storms); stormHide.region = undefined; stormHideReset(stormClock) }')
  })
})

describe('the flight is smooth (Pavel 2026-11-30: "jumpy and has sudden camera movements")', () => {
  const w = getWorld(1), stops = [...w.villages.map((v) => ({ x: v.village.cx, z: v.village.cz })), ...getLighthouses(1).map((l) => ({ x: l.x, z: l.z }))]
  const base = { x: -372, y: 8, z: 478 }, ground = (x: number, z: number): number => heightAt(1, x, z)
  const c = newEndingCtx(base, FROM, stops, ground), L = c.cum.at(-1)!
  const poseAt = (u: number) => glidePose(c, u, ground)
  it('position is continuous: no step is longer than the speed allows, and no step is a jump', () => {
    let prev = poseAt(0), maxStep = 0
    for (let i = 1; i <= 60 * 250; i++) { const p = poseAt(i / (60 * 250)); maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.z - prev.z)); prev = p }
    expect(maxStep).toBeLessThan(((L / TUNING.ending.tour) / (1 - TUNING.ending.tourEase)) / 60 * 1.05)
  })
  it('the speed is constant between the eases (arc length), and eases to zero at both ends only', () => {
    const v = (u: number): number => { const a = poseAt(u), b = poseAt(u + 1e-4); return Math.hypot(b.x - a.x, b.z - a.z) / 1e-4 }
    const mid = [0.15, 0.3, 0.45, 0.6, 0.75, 0.85].map(v), mean = mid.reduce((a, b) => a + b, 0) / mid.length
    for (const m of mid) expect(Math.abs(m - mean) / mean).toBeLessThan(0.03)
    expect(v(0.0005)).toBeLessThan(mean * 0.1); expect(v(0.9995)).toBeLessThan(mean * 0.1)
    expect(tourFraction(0)).toBe(0); expect(tourFraction(1)).toBeCloseTo(1, 9); expect(tourFraction(0.5)).toBeCloseTo(0.5, 9)
    let last = 0; for (let i = 0; i <= 1000; i++) { const f = tourFraction(i / 1000); expect(f).toBeGreaterThanOrEqual(last); last = f }
  })
  it('the heading turns gently: yaw rate stays under a bound at every sample, and pitch and distance are constant', () => {
    let prev = poseAt(0), worst = 0
    for (let i = 1; i <= 60 * 250; i++) {
      const p = poseAt(i / (60 * 250)); let d = p.yaw - prev.yaw; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU
      worst = Math.max(worst, Math.abs(d) * 60); prev = p
      expect(p.pitch).toBe(TUNING.ending.tourPitch); expect(p.distance).toBe(TUNING.ending.tourDistance)
    }
    expect(worst).toBeLessThan(0.25) // (rad / s)
  })
  it('the height stays above the ground by the margin everywhere on the path, and changes slowly', () => {
    let prev = poseAt(0).y, worstClimb = 0
    for (let i = 0; i <= 60 * 250; i++) {
      const p = poseAt(i / (60 * 250))
      expect(p.y, `at ${i}`).toBeGreaterThanOrEqual(ground(p.x, p.z) + TUNING.ending.tourUp - 0.5) // (the grid is 20 m: half a metre of interpolation)
      worstClimb = Math.max(worstClimb, Math.abs(p.y - prev) * 60); prev = p.y
    }
    expect(worstClimb).toBeLessThan(15) // (m / s)
    const ys = tourHeights(c.path, c.cum, ground, TUNING.ending.tourUp); expect(ys.length).toBeGreaterThan(10)
  })
  it('the hand-overs blend: orbit -> tour and tour -> home have no jump in position or yaw between ticks', () => {
    const K = TUNING.ending, e = newEnding('tour'); let prev = endingPose(e, c, ground)
    const jump = (a: ReturnType<typeof endingPose>, b: ReturnType<typeof endingPose>): number => Math.hypot(b.x - a.x, b.z - a.z, b.y - a.y)
    let worst = 0
    for (let i = 0; i < 60 * K.tour * K.tourBlend * 1.2; i++) { stepEnding(e, 1 / 60, false); const p = endingPose(e, c, ground); worst = Math.max(worst, jump(prev, p)); prev = p }
    expect(worst).toBeLessThan(2) // (m per tick)
    const h = newEnding('home'), left = poseAt(1); prev = endingPose(h, c, ground, left); worst = 0
    for (let i = 0; i < 60 * K.home; i++) { stepEnding(h, 1 / 60, false); if (h.phase !== 'home') break; const p = endingPose(h, c, ground, left); worst = Math.max(worst, jump(prev, p)); prev = p }
    expect(worst).toBeLessThan(5)
  })
})

describe('the world runs in the flight (Pavel 2026-11-30: "during the final fly-over, the world is frozen. can we unfreeze it?")', () => {
  const main = readFileSync('src/main.ts', 'utf8')
  it('only the tour phase runs world time', () => {
    expect(ENDING_PHASES.filter((p) => endingWorldRuns(newEnding(p)))).toEqual(['tour']); expect(endingWorldRuns(undefined)).toBe(false)
  })
  it('main.ts: the freeze follows the phase, the player\'s ship is never stepped in the ending, and no fight, Fury or swallow can start under it', () => {
    expect(main).toContain('freeze.scene = !endingWorldRuns(R.e)')
    expect(main).toContain('&& !freeze.scene && !endingRun && !openingRun) { const mine')
    expect(main).toMatch(/function canMeetAny\(\): boolean \{\n  return [^\n]*!anyCine\(\)/) // (the pirates' fight triggers and the base's fire need canMeet / canMeetAny)
    expect(main).toMatch(/const anyCine = [^\n]*!!endingRun/)
    expect(main).toMatch(/const furyOk = [^\n]*!anyCine\(\)/); expect(main).toMatch(/const swallowOk = [^\n]*cine: anyCine\(\)/)
    expect(main).toContain('if (!tour && !sight && !endingRun && !openingRun) updateSights()') // (no sight scene, no first-sight title: the wanted ones wait or are dropped by their own timeouts)
    expect(main).toContain('if (endingOn(endingRun?.e) || openingOn(openingRun?.o)) return') // (toasts are dropped, not queued; Almanac notices wait in their own queue: stepAlmanacNotice needs !anyCine())
  })
})

describe('the parked ship while world time runs in the flight (review 2026-11-30)', () => {
  const main = readFileSync('src/main.ts', 'utf8')
  it('no sand hiss or rumble, no auto-pause during the ending, and the ship starts it at rest', () => {
    expect(main).toContain('shipQuiet = stepQuiet(shipQuiet, wdt <= 0 || !!endingRun || !!openingRun, 1 / 60)')
    expect(main).toContain('rumbleQuiet = stepQuiet(rumbleQuiet, wdt <= 0 || !!endingRun || !!openingRun ||')
    expect(main).toMatch(/if \(!SCENE && !titleUp && !endingRun && !openingRun && [^\n]*afkShouldPause\(afkIdle\(\)\)\)/)
    expect(main).toMatch(/beginIntro\(\); clearMessages\(\); stopRumble\(\); occlusion\.occl = 1; sim\.vx = sim\.vz = 0/)
  })
})

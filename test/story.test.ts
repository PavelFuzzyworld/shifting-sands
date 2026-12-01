// Q475: the story flag codec and the rule for when the intro plays.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { newTalk, stepTalk } from '../src/sim/conversation.ts'
import { introTalk } from '../src/sim/talks.ts'
import { allLitBySavedStages } from '../src/sim/lighthouseRepair.ts'
import { newStorms, newStormHide, prepareStormHide, regionK, regionLevel, dieRegion, sceneStorms, stormMarks, stormStrengthAt, stormWallPuffs, withRegion } from '../src/sim/storms.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { inRegion, linePointInto } from '../src/sim/pirateLine.ts'
import { baseDown, decodeStory, encodeStory, firstSeen, introLost, introPendingFor, storyKey, tradeStarts } from '../src/sim/story.ts'

describe('the story flag', () => {
  it('has a versioned key per seed', () => { expect(storyKey(7)).toBe('shifting-sands:story:v1:seed7') })
  it('round-trips', () => {
    expect(decodeStory(encodeStory({ intro: true }))).toEqual({ intro: true })
    expect(decodeStory(encodeStory({ intro: false }))).toEqual({ intro: false })
  })
  it('refuses nothing, junk, another version and wrong types', () => {
    for (const t of [null, undefined, '', 'x', '[]', 'null', '{"v":2,"intro":true}', '{"v":1,"intro":"yes"}', '{"v":1}']) expect(decodeStory(t as string | null | undefined), String(t)).toBeUndefined()
  })
  it('plays the intro in a brand-new world, not in one with a run save and no story key, and follows a saved flag', () => {
    expect(introPendingFor(undefined, false)).toBe(true)
    expect(introPendingFor(undefined, true)).toBe(false)
    expect(introPendingFor({ intro: true }, true)).toBe(false)
    expect(introPendingFor({ intro: false }, true)).toBe(true)
    expect(introPendingFor({ intro: false }, false)).toBe(true)
  })
})

describe('first sightings (Q536)', () => {
  it('records the first pirate once and each train once, without touching the input', () => {
    const f = { intro: true }
    const a = firstSeen(f, 'pirate', 0)!
    expect(a).toEqual({ intro: true, pirate: true }); expect(f).toEqual({ intro: true })
    expect(firstSeen(a, 'pirate', 5)).toBeUndefined()
    const b = firstSeen(a, 'train', 1)!, c = firstSeen(b, 'train', 0)!
    expect(c.trains).toEqual([1, 0]); expect(firstSeen(c, 'train', 1)).toBeUndefined()
  })
  it('persists through the codec; older saves (no sightings) still load', () => {
    const f = { intro: true, pirate: true, trains: [1, 0] }
    expect(decodeStory(encodeStory(f))).toEqual(f)
    expect(decodeStory('{"v":1,"intro":true,"pirate":"yes","trains":[-1,"a",2.5,3]}')).toEqual({ intro: true, trains: [3] })
    expect(encodeStory({ intro: true })).toBe('{"v":1,"intro":true}')
  })
})

describe('the intro rules', () => {
  it('a save still in the old dinghy phase plays the intro; a sailboat or ship save does not', () => {
    expect(introPendingFor(undefined, true, 'dinghy')).toBe(true)
    expect(introPendingFor(undefined, true, 'sailboat')).toBe(false)
    expect(introPendingFor(undefined, true, 'ship')).toBe(false)
    expect(introPendingFor({ intro: true }, true, 'dinghy')).toBe(false)
  })
  it('only the intro talk finishes the intro when it is dropped', () => {
    expect(introLost('intro')).toBe(true)
    expect(introLost('welcome')).toBe(false)
  })
})

describe('the intro conversation', () => {
  it('is the mayor of the home village with several lines and ONE reply that marks the intro done', () => {
    const t = introTalk(0, 'Home'), n = t.nodes[t.start]!
    expect(n.speaker).toEqual({ role: 'mayor', vi: 0 })
    expect(n.lines.length).toBeGreaterThanOrEqual(3)
    expect(n.choices).toHaveLength(1)
    expect(n.choices[0]!.act).toBe('introDone')
  })
  it('ends only when the reply is chosen, with the introDone act', () => {
    const s = newTalk(introTalk(0, 'Home'))
    let done: ReturnType<typeof stepTalk>['done']
    for (let i = 0; i < 400 && !done; i++) done = stepTalk(s, { confirm: i % 5 === 0, skip: false }, 1 / 60).done
    expect(done?.act).toBe('introDone')
  })
})

describe('the wiring in main.ts', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('no run is saved before the intro reply, the reply saves the flag, and the start is docked (no dinghy start, no storm)', () => {
    expect(src).toMatch(/if \(!persistent \|\| !world \|\| titleUp \|\| introPending\) return/)
    expect(src).toMatch(/function finishIntro\(\)[\s\S]*?homeLost: getHomeLost\(\)[\s\S]*?saveStory\(world\.seed, \{ \.\.\.storyFlags, intro: true \}\)/) // (Q536: the sightings are kept with it)
    expect(src).toMatch(/saveStory\(world\.seed, \{ \.\.\.storyFlags, intro: stored \? stored\.intro : !introPending \}\)/)
    expect(src).toMatch(/if \(!SCENE && introPending\) \{ enterIntroDock\(\); return \}/)
    expect(src).toMatch(/function saveMap\([^)]*\): void \{\n  if \(introPending\) return/)
    expect(src).toMatch(/const NO_INTRO = import\.meta\.env\.DEV && PARAMS\.has\('nointro'\)/)
    expect(src).not.toMatch(/dinghyStart|updateStorm|drawHomeBeacon|takeShip/)
  })
})

describe('the home village\'s trade toast (Q821)', () => {
  it('a new game: the home does not trade at the first check (two of its people are lost), then it is announced once when they are home; a world saved before Q821 trades at home at once and is never announced', () => {
    const first = tradeStarts({ intro: true, homeLost: 2 }, [false, false, false])
    expect(first.fresh).toEqual([]); expect(first.flags.trade).toEqual([])
    const home = tradeStarts(first.flags, [true, false, false])
    expect(home.fresh).toEqual([0]); expect(tradeStarts(home.flags, [true, false, false]).fresh).toEqual([])
    const old = tradeStarts({ intro: true }, [true, false, false])
    expect(old.fresh).toEqual([]); expect(old.flags.trade).toEqual([0])
  })
  it('the homeLost flag survives the codec, a bad value is dropped, and an absent one stays absent', () => {
    expect(decodeStory(encodeStory({ intro: true, homeLost: 2 }))?.homeLost).toBe(2)
    expect(decodeStory(encodeStory({ intro: true }))?.homeLost).toBeUndefined()
    expect(decodeStory(JSON.stringify({ v: 1, intro: true, homeLost: -1 }))?.homeLost).toBeUndefined()
    expect(decodeStory(JSON.stringify({ v: 1, intro: true, homeLost: 1.5 }))?.homeLost).toBeUndefined()
  })
})

describe('Trade starts up (Q662 slice 3)', () => {
  it('the first check records what trades now silently, even a village that trades already (Q821: the home too only when it trades)', () => {
    const r = tradeStarts({ intro: true }, [false, true, false, true])
    expect(r.fresh).toEqual([]); expect(r.flags.trade).toEqual([1, 3])
    expect(tradeStarts({ intro: true }, [false, false]).flags.trade).toEqual([]) // (Q821: the home village is no longer recorded by default: a new game's home does not trade until its lost people are home, and then its toast fires)
    expect(tradeStarts({ intro: true }, [true, false]).flags.trade).toEqual([0]) // (a world saved before Q821: the home trades, recorded silently: no toast)
  })
  it('after that a village that starts trading is announced once, then never again', () => {
    const a = tradeStarts({ intro: true, trade: [0] }, [true, false, true])
    expect(a.fresh).toEqual([2]); expect(a.flags.trade).toEqual([0, 2])
    const b = tradeStarts(a.flags, [true, false, true])
    expect(b.fresh).toEqual([]); expect(b.flags).toBe(a.flags) // (nothing new: the same object, so nothing is saved)
    expect(tradeStarts(b.flags, [true, true, true]).fresh).toEqual([1])
  })
  it('does not change its input, and the record survives the codec (and a reload does not re-announce)', () => {
    const f = { intro: true, trade: [0, 2] }; tradeStarts(f, [true, true, true]); expect(f.trade).toEqual([0, 2])
    const back = decodeStory(encodeStory(f))!
    expect(back).toEqual(f); expect(tradeStarts(back, [true, false, true]).fresh).toEqual([])
    expect(decodeStory('{"v":1,"intro":true,"trade":[1,-2,"a",3.5,4]}')).toEqual({ intro: true, trade: [1, 4] })
    expect(encodeStory({ intro: true })).toBe('{"v":1,"intro":true}') // (older saves: no record = the first check seeds it)
  })
})

describe('baseDestroyed (Q794 groundwork)', () => {
  it('is saved only when true and read back; an older save, or a value that is not true, decodes false', () => {
    const f = { intro: true, stormLifted: true as const, baseDestroyed: true as const }
    expect(decodeStory(encodeStory(f))).toEqual(f)
    expect(encodeStory({ intro: true, baseDestroyed: false })).toBe('{"v":1,"intro":true}')
    expect(decodeStory('{"v":1,"intro":true}')!.baseDestroyed).toBeUndefined()
    expect(decodeStory('{"v":1,"intro":true,"baseDestroyed":"yes"}')!.baseDestroyed).toBeUndefined()
    expect(baseDown(decodeStory('{"v":1,"intro":true,"stormLifted":true}')!)).toBe(false)
    expect(baseDown(decodeStory(encodeStory(f))!)).toBe(true)
    expect(baseDown({ intro: true, baseDestroyed: false })).toBe(false)
  })
  it('main.ts: the toggle is dev-only, free sailing only, saves the story and calls applyStoryStage; __spike has both hooks', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/if \(act\.toggleBase\) devToggleBase\(\)/)
    expect(src).toMatch(/function setBaseDestroyed\(on: boolean\): void \{\n  if \(!DEBUG_OK\) return\n  if \(SCENE \|\| UTOPIA_URL \|\| !world\)[\s\S]{0,800}setBaseFlag\(on\)/)
    expect(src).toMatch(/function setBaseFlag\(on: boolean\): void \{[\s\S]{0,200}saveStoryNow\(\)[\s\S]{0,200}applyStoryStage\(\)/) // (Q772 S3b: the real fall goes through the same flag setter)
    expect(src).toContain('setBaseDestroyed: (on: boolean) => setBaseDestroyed(on)')
    expect(src).toContain('story: () => ({ ...storyFlags, want: sightWant })') // (existing hook: shows baseDestroyed too)
  })
})

describe('the storm eases and survives a reload (Q768 review, Q772 S0)', () => {
  it('stormLifted is saved and read back; absent or not true means the scene has not played; older saves still load', () => {
    const f = { intro: true, stormLifted: true as const }
    expect(decodeStory(encodeStory(f))).toEqual(f)
    expect(encodeStory({ intro: true })).toBe('{"v":1,"intro":true}')
    expect(decodeStory('{"v":1,"intro":true}')!.stormLifted).toBeUndefined()
    expect(decodeStory('{"v":1,"intro":true,"stormLifted":"yes"}')!.stormLifted).toBeUndefined()
  })
  it('main.ts (Q772 S0): the region level comes from regionLevel at load (light after the lift played, gone only for the base / Utopia / the perfect world); a lit, unlifted free-sailing game wants the scene; the scene ends at the light level and saves the flag', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toContain('const stormLiftedSaved = ')
    expect(src).toContain('regionLevel(endingPending(savedStory) ? { ...savedStory, baseDestroyed: undefined } : savedStory, allLitNow(), UTOPIA || dockProg.perfect)') // (Q772 S5: savedStory = the saved flags, or { intro: true } for a scene / a new game; a destroyed base whose ending is unfinished keeps its storm)
    expect(src).toContain('loadStory(world.seed) ?? { intro: true }')
    expect(src).toMatch(/regionLvl > 0\) \{ withRegion\(storms, world\.seed\); if \(regionLvl < 1\) storms\.regionFade = regionLvl \}/)
    expect(src).toMatch(/if \(persistent && allLitNow\(\) && !stormLiftedSaved && !dockProg\.perfect && storms\.region\) liftWant = true/)
    expect(src).toMatch(/if \(liftTarget\(\) <= 0\) liftRegion\(storms\); else storms\.regionFade = liftTarget\(\); markStormLifted\(\) \}/)
    expect(src).not.toMatch(/\{ liftRegion\(storms\); markStormLifted\(\) \}/) // (no full lift any more)
    expect(src).toMatch(/function markStormLifted\(\)[\s\S]{0,500}stormLifted: true/)
  })
})

describe('every lighthouse lit by saved stages (Q768 review)', () => {
  it('needs the builder at 3 for a broken tower and the operator at 3 for a whole one; a world with only one kind needs only that; none: never', () => {
    expect(allLitBySavedStages(true, true, 3, 3)).toBe(true)
    expect(allLitBySavedStages(true, true, 3, 2)).toBe(false); expect(allLitBySavedStages(true, true, 2, 3)).toBe(false)
    expect(allLitBySavedStages(true, false, 3, 0)).toBe(true); expect(allLitBySavedStages(false, true, 0, 3)).toBe(true)
    expect(allLitBySavedStages(true, false, 0, 3)).toBe(false); expect(allLitBySavedStages(false, false, 3, 3)).toBe(false)
  })
})

describe('regionLevel (Q772 S0)', () => {
  const L = TUNING.storms.regionLight
  it('light stays <= 0.5 (so hiding and the map outline stay off) and above 0', () => { expect(L).toBeGreaterThan(0); expect(L).toBeLessThanOrEqual(0.5) })
  it('truth table: base down or Utopia / perfect with both lit = 0; lift played = light; otherwise full', () => {
    expect(regionLevel({}, false, false)).toBe(1)
    expect(regionLevel({}, true, false)).toBe(1) // (lit, the scene not played yet)
    expect(regionLevel({ stormLifted: true }, true, false)).toBe(L)
    expect(regionLevel({ stormLifted: true }, false, false)).toBe(L)
    expect(regionLevel({ baseDestroyed: true }, false, false)).toBe(0)
    expect(regionLevel({ stormLifted: true, baseDestroyed: true }, true, false)).toBe(0)
    expect(regionLevel({}, true, true)).toBe(0) // (Utopia / perfect world, both lit: no storm)
    expect(regionLevel({}, false, true)).toBe(1) // (not lit yet: the storm is there)
    expect(regionLevel({ baseDestroyed: false }, false, false)).toBe(1)
  })
  it('an old save with stormLifted loads at the light level', () => {
    const f = decodeStory('{"v":1,"intro":true,"stormLifted":true}')!
    expect(regionLevel(f, true, false)).toBe(L)
  })
  it('a light region does not hide anything and draws no map outline; its wall is thin and it stays passable', () => {
    const st = withRegion(newStorms(1), 1); st.regionFade = L
    const r = st.region!, mid: [number, number] = [0, 0], nxt: [number, number] = [0, 0]
    linePointInto(r, r.length / 2, mid); linePointInto(r, r.length / 2 + 5, nxt)
    let nx = -(nxt[1] - mid[1]), nz = nxt[0] - mid[0]; const l = Math.hypot(nx, nz); nx /= l; nz /= l
    if (!inRegion(r, mid[0] + nx * 100, mid[1] + nz * 100)) { nx = -nx; nz = -nz }
    const ox = mid[0] - nx * 200, oz = mid[1] - nz * 200, ix = mid[0] + nx * 100, iz = mid[1] + nz * 100
    const h = newStormHide(); prepareStormHide(h, st, ox, oz, ox, oz)
    expect(h.region).toBeUndefined()
    expect(stormMarks(st, ox, oz, 0).some((m) => m.sev === 2)).toBe(false)
    expect(stormStrengthAt(st, ix, iz)).toBeCloseTo(L, 6)
    const full = withRegion(newStorms(1), 1)
    const a = stormWallPuffs(full, ox, oz, 10, TUNING.storms.wallPuffs, []).map((p) => p.alpha), b = stormWallPuffs(st, ox, oz, 10, TUNING.storms.wallPuffs, []).map((p) => p.alpha)
    expect(b.length).toBe(a.length); b.forEach((v, i) => expect(v).toBeCloseTo(a[i]! * L, 9))
  })
  it('dieRegion fades the light storm to nothing over its seconds, then removes it for good', () => {
    const st = withRegion(newStorms(1), 1); st.regionFade = L
    expect(dieRegion(st, 0, 5)).toBe(false); expect(regionK(st)).toBeCloseTo(L, 9)
    expect(dieRegion(st, 2.5, 5)).toBe(false); expect(regionK(st)).toBeCloseTo(L / 2, 9)
    expect(st.region).toBeDefined()
    expect(dieRegion(st, 5, 5)).toBe(true)
    expect(st.region).toBeUndefined(); expect(st.regionFade).toBeUndefined(); expect(st.regionDieFrom).toBeUndefined()
    expect(dieRegion(st, 6, 5)).toBe(true) // (already gone)
    const full = withRegion(newStorms(1), 1) // (from full)
    dieRegion(full, 1, 4); expect(regionK(full)).toBeCloseTo(0.75, 9)
  })
  it('the scene storm-light has the light level and no line ships', () => {
    const st = sceneStorms(1, 'region-light', { x: 0, z: 0 }, { dx: 1, dz: 0 })
    expect(st.region).toBeDefined(); expect(regionK(st)).toBe(L)
  })
})

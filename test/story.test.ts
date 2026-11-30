// Q475: the story flag codec and the rule for when the intro plays.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { newTalk, stepTalk } from '../src/sim/conversation.ts'
import { introTalk } from '../src/sim/talks.ts'
import { allLitBySavedStages } from '../src/sim/lighthouseRepair.ts'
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
    expect(src).toMatch(/function finishIntro\(\)[^}]*saveStory\(world\.seed, \{ \.\.\.storyFlags, intro: true \}\)/) // (Q536: the sightings are kept with it)
    expect(src).toMatch(/saveStory\(world\.seed, \{ \.\.\.storyFlags, intro: stored \? stored\.intro : !introPending \}\)/)
    expect(src).toMatch(/if \(!SCENE && introPending\) \{ enterIntroDock\(\); return \}/)
    expect(src).toMatch(/function saveMap\([^)]*\): void \{\n  if \(introPending\) return/)
    expect(src).toMatch(/const NO_INTRO = import\.meta\.env\.DEV && PARAMS\.has\('nointro'\)/)
    expect(src).not.toMatch(/dinghyStart|updateStorm|drawHomeBeacon|takeShip/)
  })
})

describe('Trade starts up (Q662 slice 3)', () => {
  it('the first check records what trades now (and home) silently, even a village that trades already', () => {
    const r = tradeStarts({ intro: true }, [false, true, false, true])
    expect(r.fresh).toEqual([]); expect(r.flags.trade).toEqual([0, 1, 3])
    expect(tradeStarts({ intro: true }, [false, false]).flags.trade).toEqual([0]) // (home is always recorded: no message for it)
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
    expect(src).toMatch(/function setBaseDestroyed\(on: boolean\): void \{\n  if \(!DEBUG_OK\) return\n  if \(SCENE \|\| UTOPIA \|\| !world\)[\s\S]{0,400}saveStoryNow\(\)[\s\S]{0,200}applyStoryStage\(\)/)
    expect(src).toContain('setBaseDestroyed: (on: boolean) => setBaseDestroyed(on)')
    expect(src).toContain('story: () => ({ ...storyFlags, want: sightWant })') // (existing hook: shows baseDestroyed too)
  })
})

describe('the storm lift survives a reload (Q768 review)', () => {
  it('stormLifted is saved and read back; absent or not true means the scene has not played; older saves still load', () => {
    const f = { intro: true, stormLifted: true as const }
    expect(decodeStory(encodeStory(f))).toEqual(f)
    expect(encodeStory({ intro: true })).toBe('{"v":1,"intro":true}')
    expect(decodeStory('{"v":1,"intro":true}')!.stormLifted).toBeUndefined()
    expect(decodeStory('{"v":1,"intro":true,"stormLifted":"yes"}')!.stormLifted).toBeUndefined()
  })
  it('main.ts: the region is made unless every tower is lit AND the lift played (or Utopia / the perfect world); a lit, unlifted free-sailing game wants the scene; the scene\'s end (or a skip) saves the flag', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toContain('const stormLiftedSaved = ')
    expect(src).toMatch(/!\(allLitNow\(\) && \(stormLiftedSaved \|\| UTOPIA \|\| dockProg\.perfect\)\)\) withRegion\(storms, world\.seed\)/)
    expect(src).toMatch(/if \(persistent && allLitNow\(\) && !stormLiftedSaved && !dockProg\.perfect && storms\.region\) liftWant = true/)
    expect(src).toMatch(/liftRegion\(storms\); markStormLifted\(\) \}/)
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

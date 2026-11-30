// Q395: the outcome scene's state machine (src/sim/outcomeScene.ts): the timing of the lines, skipping one at a time or all, the wake, the black, and the words.
import { describe, expect, it } from 'vitest'
import { LOSS_DARK_BEATS, lossDarkBeats, beatAlpha, beatLength, lossBeats, newOutScene, sceneBlack, sceneKindOf, stepOutcome, swallowBeats, winBeats } from '../src/sim/outcomeScene.ts'
import { joinVillages, outcomeText } from '../src/content/outcome.ts'
import { TUNING } from '../src/sim/tuning.ts'

const run = (s: ReturnType<typeof newOutScene>, seconds: number): { wakes: number; done: boolean } => {
  let wakes = 0, done = false
  for (let i = 0; i < seconds * 60 && !done; i++) { const r = stepOutcome(s, 1 / 60, undefined); if (r.wake) wakes++; done = r.done }
  return { wakes, done }
}
const info = { hadTimber: true, village: 'Dune', pickedUp: 2, lost: 3, at: ['Dune', 'Reed'] }

describe('a win scene (over the world)', () => {
  it('shows its line for TUNING.pirates.scene.win seconds and ends; there is no black and no wake', () => {
    const s = newOutScene(winBeats('sunk'))
    expect(sceneBlack(s)).toBe(0)
    const r = run(s, TUNING.pirates.scene.win - 0.2)
    expect(r.done).toBe(false)
    expect(run(s, 0.5)).toEqual({ wakes: 0, done: true })
  })
  it('the line fades in, holds and fades out', () => {
    const s = newOutScene(winBeats('robbed', 2))
    expect(beatAlpha(s)).toBe(0)
    run(s, 1)
    expect(beatAlpha(s)).toBe(1)
    run(s, TUNING.pirates.scene.win - 1 - 0.1)
    expect(beatAlpha(s)).toBeLessThan(0.5)
  })
  it('the words say what happened (and the loot count)', () => {
    expect(winBeats('sunk')[0]!.text).toBe(outcomeText('sunk'))
    expect(winBeats('robbed', 2)[0]!.sub).toBe(outcomeText('robbedSub', { n: 2 }))
    expect(winBeats('spared')[0]!.sub).toBe(outcomeText('sparedSub'))
    expect(winBeats('cargoFull')[0]!.sub).toBe(outcomeText('fullSub'))
    expect(winBeats('drawn')[0]!.text.length).toBeGreaterThan(5)
  })
  it('SKIP ends it at once; a beat skip on a one-beat scene ends it too (but not in the first moments: the press that closed the outcome screen is still down)', () => {
    const s = newOutScene(winBeats('sunk')); expect(stepOutcome(s, 1 / 60, 'all')).toEqual({ wake: false, done: false })
    run(s, TUNING.pirates.scene.debounce); expect(stepOutcome(s, 1 / 60, 'all')).toEqual({ wake: false, done: true })
    const t = newOutScene(winBeats('sunk')); run(t, TUNING.pirates.scene.debounce); expect(stepOutcome(t, 1 / 60, 'beat')).toEqual({ wake: false, done: true })
  })
})

describe('a loss scene (black, then the village)', () => {
  const beats = lossBeats(info)
  it('has 3 lines over the black, then 2 at the village', () => {
    expect(beats.length).toBe(5); expect(LOSS_DARK_BEATS).toBe(3)
    expect(beats[0]!.text).toBe(outcomeText('lostOverrun')); expect(beats[1]!.text).toBe(outcomeText('lostTimber')); expect(beats[2]!.text).toBe(outcomeText('lostScattered'))
    expect(beats[3]!.text).toBe(outcomeText('wake', { village: 'Dune' })); expect(beats[3]!.sub).toBe(outcomeText('wakeSub'))
    expect(beats[4]!.text).toBe(outcomeText('foundSome', { n: 2, villages: 'Dune and Reed' })); expect(beats[4]!.sub).toBe(outcomeText('lostSome', { m: 3 }))
  })
  it('says the ship is lost (Pavel 2026-11-20: you wake in a sailboat, the ship destroyed, nothing mends it for free)', () => {
    expect(beats.map((b) => `${b.text} ${b.sub ?? ''}`).join(' ')).toContain(outcomeText('wakeSub'))
    for (const b of beats) expect(`${b.text} ${b.sub ?? ''}`).not.toMatch(/mended|repaired/i)
  })
  it('the black fades in, the world changes ONCE after the 3 black lines, then the black goes and the 2 lines show', () => {
    const s = newOutScene(beats, LOSS_DARK_BEATS)
    expect(sceneBlack(s)).toBe(0)
    let wakes = 0, at = -1, blackAtWake = 0
    for (let i = 0; i < 40 * 60 && !(s.i >= beats.length); i++) {
      const r = stepOutcome(s, 1 / 60, undefined)
      if (r.wake) { wakes++; at = s.clock; blackAtWake = sceneBlack(s) }
      if (r.done) break
    }
    expect(wakes).toBe(1)
    expect(blackAtWake).toBeGreaterThan(0.99)
    const dark = TUNING.pirates.fade.out * 0.7 + 3 * TUNING.pirates.scene.beat
    expect(at).toBeGreaterThan(dark - 0.1); expect(at).toBeLessThan(dark + 0.1)
    expect(sceneBlack(s)).toBe(0) // (the world is fully back by the end)
  })
  it('the black stays up through the dark lines and fades out after the wake', () => {
    const s = newOutScene(beats, LOSS_DARK_BEATS)
    run(s, TUNING.pirates.fade.out + 0.1)
    expect(sceneBlack(s)).toBe(1)
    while (s.woke === undefined) stepOutcome(s, 1 / 60, undefined)
    expect(sceneBlack(s)).toBe(1)
    run(s, TUNING.pirates.fade.in / 2)
    expect(sceneBlack(s)).toBeGreaterThan(0.2); expect(sceneBlack(s)).toBeLessThan(0.8)
    run(s, TUNING.pirates.fade.in)
    expect(sceneBlack(s)).toBe(0)
  })
  it('a skip moves a line at a time: three skips reach the wake (once), the first one only shows the first line', () => {
    const s = newOutScene(beats, LOSS_DARK_BEATS)
    s.clock = 1 // (past the debounce)
    expect(stepOutcome(s, 1 / 60, 'beat')).toEqual({ wake: false, done: false }); expect(s.i).toBe(0); expect(s.t).toBe(0)
    expect(stepOutcome(s, 1 / 60, 'beat').wake).toBe(false); expect(s.i).toBe(1)
    expect(stepOutcome(s, 1 / 60, 'beat').wake).toBe(false); expect(s.i).toBe(2)
    expect(stepOutcome(s, 1 / 60, 'beat').wake).toBe(true); expect(s.i).toBe(3)
    expect(stepOutcome(s, 1 / 60, 'beat')).toEqual({ wake: false, done: false }); expect(s.i).toBe(4)
    expect(stepOutcome(s, 1 / 60, 'beat')).toEqual({ wake: false, done: true })
  })
  it('skipping all wakes the player (once) and ends the scene; skipping all after the wake only ends it', () => {
    const s = newOutScene(beats, LOSS_DARK_BEATS)
    expect(stepOutcome(s, 1 / 60, 'all')).toEqual({ wake: false, done: false }) // (debounce)
    s.clock = 1
    expect(stepOutcome(s, 1 / 60, 'all')).toEqual({ wake: true, done: true })
    const t = newOutScene(beats, LOSS_DARK_BEATS)
    while (t.woke === undefined) stepOutcome(t, 1 / 60, undefined)
    expect(stepOutcome(t, 1 / 60, 'all')).toEqual({ wake: false, done: true })
  })
  it('the lines are as long as the tuning says', () => {
    expect(beatLength({ dark: 3 }, 0)).toBe(TUNING.pirates.scene.beat); expect(beatLength({ dark: 3 }, 3)).toBe(TUNING.pirates.scene.wake); expect(beatLength({ dark: 0 }, 0)).toBe(TUNING.pirates.scene.win)
  })
})

describe('a yield scene', () => {
  it('with coins taken: the lumber and the coin icon; without: just the lumber', () => {
    const some = winBeats('yielded', 25)[0]!, none = winBeats('yielded', 0)[0]!
    expect(some.text).toContain(outcomeText('yielded')); expect(some.sub).toBe(outcomeText('yieldedSub', { n: 25 })); expect(some.sub).not.toMatch(/\{/)
    expect(none.sub).toBe(outcomeText('yieldedNone')); expect(none.sub).not.toMatch(/\uE000|\d/)
  })
})

describe('the summary line', () => {
  it('names up to two villages, then "and elsewhere"; says nobody when nobody was picked up or lost', () => {
    const three = lossBeats({ ...info, at: ['A', 'B', 'C'] })[4]!.text
    expect(three).toBe(outcomeText('foundSome', { n: 2, villages: joinVillages(['A', 'B', 'C']) })) // (the first two are named, the third is not)
    expect(joinVillages(['A', 'B', 'C'])).toContain('A'); expect(joinVillages(['A', 'B', 'C'])).toContain('B'); expect(joinVillages(['A', 'B', 'C'])).not.toContain('C')
    expect(joinVillages(['A', 'B'])).toContain('A'); expect(joinVillages(['A', 'B'])).toContain('B'); expect(joinVillages(['A'])).toBe('A'); expect(joinVillages([])).toBe('')
    expect(lossBeats({ ...info, pickedUp: 0, at: [] })[4]!.text).toBe(outcomeText('foundNone'))
    expect(lossBeats({ ...info, lost: 0 })[4]!.sub).toBe(outcomeText('lostNone'))
    expect(lossBeats(info)[1]!.sub).toBeUndefined(); expect(lossBeats({ ...info, coins: 0 })[1]!.sub).toBeUndefined()
    expect(lossBeats({ ...info, coins: 30 })[1]!.sub).toBe(outcomeText('lostCoins', { n: 30 })) // (Q750: a ship sunk by the pirate line pays a full repair)
    const alone = { ...info, pickedUp: 0, lost: 0, at: [] }
    expect(lossBeats(alone).map((b) => b.text)).not.toContain(lossBeats(info)[2]!.text) // (Q608: alone aboard: no scattering line)
    expect(lossBeats(alone)).toHaveLength(4); expect(lossBeats(alone)[3]!.text).toBe(outcomeText('nobodyAboard'))
    const otto = { name: 'Otto', village: 'Goldbar' }, walter = { name: 'Walter', village: 'Saltwick' }, home = outcomeText('goneHome', otto), home2 = outcomeText('goneHome', walter) // (Q769 / Q770: the builder and the keeper go home after a loss: one last beat each, over the world; alone aboard the first replaces "You were alone aboard")
    expect(home).toBe('Otto has gone home to Goldbar'); expect(home2).toBe('Walter has gone home to Saltwick')
    expect(lossBeats({ ...alone, home: [otto] }).map((b) => b.text)).toEqual([...lossBeats(alone).slice(0, -1).map((b) => b.text), home])
    expect(lossBeats({ ...info, home: [otto] }).map((b) => b.text)).toEqual([...lossBeats(info).map((b) => b.text), home])
    expect(lossBeats({ ...alone, home: [otto, walter] }).map((b) => b.text)).toEqual([...lossBeats(alone).slice(0, -1).map((b) => b.text), home, home2]) // (both aboard: both named, in order)
    expect(lossBeats({ ...info, home: [walter] }).map((b) => b.text)).toEqual([...lossBeats(info).map((b) => b.text), home2])
    expect(lossBeats({ ...alone, home: [] })).toEqual(lossBeats(alone))
    expect(lossDarkBeats({ ...info, home: [otto, walter] } as never)).toBe(lossDarkBeats(info))
    expect([lossDarkBeats(alone), lossDarkBeats(info)]).toEqual([2, LOSS_DARK_BEATS])
    expect(lossBeats(info)[2]!.text).toBe(outcomeText('lostScattered'))
    expect(lossBeats({ ...info, hadTimber: false })[1]!.text).toBe(outcomeText('lostScattered')); expect(lossBeats({ ...info, hadTimber: false, coins: 30 })[1]!.text).toBe(outcomeText('lostNoTimber')) // (Pavel 2026-11-28: an empty hold and no fine has no beat)
    expect(lossDarkBeats({ ...info, hadTimber: false })).toBe(2); expect(lossDarkBeats({ ...info, pickedUp: 0, lost: 0, hadTimber: false })).toBe(1); expect(lossDarkBeats({ ...info, hadTimber: false, coins: 30 })).toBe(3)
    expect(lossBeats({ ...info, hadGoods: true })[1]!.text).toBe(outcomeText('lostBoth')); expect(lossBeats({ ...info, hadTimber: false, hadGoods: true })[1]!.text).toBe(outcomeText('lostGoods')); expect(lossBeats(info)[1]!.text).toBe(outcomeText('lostTimber')) // (Q662 slice 3: what was aboard)
  })
})

describe('the dark beats of a loss scene (Q754)', () => {
  it('end exactly at the wake in every combination of travellers, cargo and fine', () => {
    for (const alone of [false, true]) for (const hadTimber of [false, true]) for (const coins of [0, 30]) {
      const i = { ...info, hadTimber, coins, ...(alone ? { pickedUp: 0, lost: 0, at: [] } : {}) }
      expect(lossBeats(i).findIndex((b) => b.text === outcomeText('wake', { village: 'Dune' })), JSON.stringify({ alone, hadTimber, coins })).toBe(lossDarkBeats(i))
    }
  })
})

describe('which scene a fight plays', () => {
  it('sunk, a draw, a surrender taken / not possible / let go / empty', () => {
    expect(sceneKindOf('sunk', 'continue', undefined, false)).toBe('sunk')
    expect(sceneKindOf('drawn', 'continue', undefined, false)).toBe('drawn')
    expect(sceneKindOf('robbed', 'loot', 'take', true)).toBe('robbed')
    expect(sceneKindOf('robbed', 'loot', 'take', false)).toBe('cargoFull')
    expect(sceneKindOf('spared', 'loot', 'letgo', false)).toBe('spared')
    expect(sceneKindOf('spared', 'continue', undefined, false)).toBe('noCargo')
    expect(sceneKindOf('won', 'continue', undefined, false)).toBeUndefined()
  })
})

describe('a full hold still patches the hull from the pirate\'s lumber (Pavel 2026-11-20)', () => {
  it('the cargo-full scene says the repair when there was one, and the old line when not', async () => {
    const { winBeats } = await import('../src/sim/outcomeScene.ts')
    expect(winBeats('cargoFull', 0, { a: 6, b: 10, d: 4 })[0]!.sub).toMatch(/stays on the sand.*patch your hull: \+4 \(6 → 10\)/)
    expect(winBeats('cargoFull', 0)[0]!.sub).toMatch(/stays on the sand/)
  })
})

describe('a swallow scene (Q758)', () => {
  it('has two beats, the first over the black; the second names the village and (only when a point was lost) the hull', () => {
    const b = swallowBeats('Dune', true)
    expect(b).toHaveLength(2)
    expect(b[0]).toEqual({ text: outcomeText('swallowed'), sub: outcomeText('swallowedSub') })
    expect(b[1]).toEqual({ text: outcomeText('swallowWake', { village: 'Dune' }), sub: outcomeText('swallowHurt') })
    expect(swallowBeats('Dune', false)[1]!.sub).toBeUndefined()
    expect(swallowBeats(undefined, true)[1]!.text).toBe(outcomeText('swallowWakeRift'))
    expect(newOutScene(b, 1).dark).toBe(1)
  })
  it('the whole scene fits TUNING.cine.max, and the world changes (wake) exactly once, after the dark beat', () => {
    const s = newOutScene(swallowBeats('Dune', true), 1)
    let wakes = 0, t = 0, done = false
    while (!done && t < 20) { const r = stepOutcome(s, 1 / 60, undefined); t += 1 / 60; if (r.wake) { wakes++; expect(t).toBeGreaterThan(TUNING.pirates.scene.beat) } done = r.done }
    expect(done).toBe(true)
    expect(wakes).toBe(1)
    expect(t).toBeLessThanOrEqual(TUNING.cine.max)
  })
  it('skipping all (after the debounce) wakes once and ends; the black is full before the wake', () => {
    const s = newOutScene(swallowBeats('Dune', false), 1)
    run(s, 1.5)
    expect(sceneBlack(s)).toBe(1)
    const r = stepOutcome(s, 1 / 60, 'all')
    expect(r).toEqual({ wake: true, done: true })
    expect(stepOutcome(s, 1 / 60, 'all').wake).toBe(false)
  })
  it('the words have no dev wording', () => {
    for (const id of ['swallowed', 'swallowedSub', 'swallowWake', 'swallowWakeRift', 'swallowHurt'] as const) expect(outcomeText(id, { village: 'X' })).not.toMatch(/Q\d|TODO|debug/i)
  })
})

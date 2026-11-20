// Q376 slice 2: the encounters in free sailing (src/sim/encounter.ts): the player's hull as a persistent stat (carried into a fight, kept, repaired free at a dock), the stage and the pirate's glide onto it, the ends of a Standoff
// (what happens to the pirate, the timber and the player), where the player wakes after a loss, the fade, and the saved fight (the key, round trip, and that a reload at the player's turn cannot re-roll).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyAction, endPlayerTurn, newBattle, roll, type Outcome } from '../src/sim/battle.ts'
import { newRun, playerAct } from '../src/sim/battleRun.ts'
import { right } from '../src/sim/axes.ts'
import { battleKey, clampHull, decodeFight, encodeFight, endingOf, fadeAlpha, fadeLength, fadeSwitchAt, glidePose, hullAfter, hullMax, needsRepair, settle, stageFor, turnHeading, timberAfterLoss, wakeSlot, wakeVillage } from '../src/sim/encounter.ts'
import { loadTimber, newDockProgress } from '../src/sim/dockProgress.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('the player\'s hull', () => {
  it('starts whole, is clamped into 1..max, and a missing or junk value is whole', () => {
    expect(hullMax()).toBe(TUNING.tiers.ship.hull)
    expect(clampHull(undefined)).toBe(hullMax()); expect(clampHull(NaN)).toBe(hullMax())
    expect(clampHull(5)).toBe(5); expect(clampHull(0)).toBe(1); expect(clampHull(-3)).toBe(1); expect(clampHull(999)).toBe(hullMax()); expect(clampHull(6.4)).toBe(6)
    expect(needsRepair(hullMax())).toBe(false); expect(needsRepair(hullMax() - 1)).toBe(true)
  })
  it('is carried into a Standoff: the fight starts with the hull the player has', () => {
    expect(newBattle(1, 'pirateMedium').ships.player.hull).toBe(hullMax())
    expect(newBattle(1, 'pirateMedium', 7).ships.player.hull).toBe(7)
    expect(newBattle(1, 'pirateMedium', 7).ships.player.hullMax).toBe(hullMax())
    expect(newBattle(1, 'pirateMedium', 0).ships.player.hull).toBe(1)
    expect(newBattle(1, 'pirateMedium', 99).ships.player.hull).toBe(hullMax())
    expect(newRun(1, 'pirateMedium', undefined, 5).s.ships.player.hull).toBe(5)
  })
  it('what is left after a fight is kept (patching counts, never under 1); after a loss the ship is whole again', () => {
    const s = newBattle(1, 'pirateMedium', 8)
    expect(hullAfter(s)).toBe(8)
    s.ships.player.hull = 0
    expect(hullAfter(s)).toBe(1) // (an unfinished fight: never 0 outside it)
    s.over = { winner: 'enemy', how: 'sunk' }
    expect(hullAfter(s)).toBe(hullMax())
    const t = newBattle(1, 'pirateMedium', 4)
    t.over = { winner: 'player', how: 'yielded' }
    expect(hullAfter(t)).toBe(4)
  })
})

describe('the stage (Q402: both ships stay where they are and turn broadside)', () => {
  const player = { x: 100, z: 100, heading: 0.7 }
  it('keeps both positions; both turn to the same heading, with the pirate on the player\'s starboard, wherever it is and however far', () => {
    for (const a of [0, 0.8, 1.6, 2.4, 3.14, 4, 5, 5.9]) for (const d of [TUNING.battle.minGap, 28, 59]) {
      const enemy = { x: player.x + Math.cos(a) * d, z: player.z + Math.sin(a) * d }, st = stageFor(player, enemy)
      expect(st.player.x).toBe(player.x); expect(st.player.z).toBe(player.z); expect(st.enemy.x).toBeCloseTo(enemy.x, 6); expect(st.enemy.z).toBeCloseTo(enemy.z, 6)
      expect(st.enemy.heading).toBe(st.player.heading)
      const [rx, rz] = right(st.player.heading)
      expect(rx * (enemy.x - player.x) + rz * (enemy.z - player.z)).toBeCloseTo(d, 6) // (dead on the starboard beam)
    }
  })
  it('a pirate closer than minGap stands off to minGap along the same bearing (never hull in hull); on top of the player it takes the player\'s heading', () => {
    const st = stageFor(player, { x: player.x + 3, z: player.z })
    expect(Math.hypot(st.enemy.x - player.x, st.enemy.z - player.z)).toBeCloseTo(TUNING.battle.minGap, 6); expect(st.enemy.x).toBeGreaterThan(player.x)
    expect(stageFor(player, player).player.heading).toBe(player.heading)
  })
  it('the opening only turns the pirate in place (no glide), ending exactly in its stance', () => {
    const from = { x: 130, z: 110, heading: 2 }, st = stageFor(player, from)
    for (let u = 0; u <= 1; u += 0.1) { const g = glidePose(from, st.enemy, player, u); expect(g.x).toBeCloseTo(from.x, 6); expect(g.z).toBeCloseTo(from.z, 6) }
    expect(glidePose(from, st.enemy, player, 1).heading).toBeCloseTo(st.enemy.heading, 6)
  })
  it('the player\'s turn goes the shorter way round and ends exactly on the stance', () => {
    expect(turnHeading(0.1, -0.1, 1)).toBeCloseTo(-0.1, 9); expect(turnHeading(3, -3, 0.5)).toBeGreaterThan(3) // (through pi, not back through 0)
    expect(turnHeading(1, 2, 0)).toBe(1)
  })
})

describe('the ends of a Standoff', () => {
  const won = (how: 'sunk' | 'yielded'): Outcome => ({ winner: 'player', how }), lost = (how: 'sunk' | 'yielded'): Outcome => ({ winner: 'enemy', how })
  it('a win by sinking: a wreck, nothing changes hands, no wake', () => {
    expect(settle(won('sunk'))).toEqual({ pirate: 'sunk', gain: 0, lose: false, wake: false })
    expect(endingOf(won('sunk'), true)).toBe('continue')
  })
  it('a surrender asks what to do with the cargo (when they have any): take it (timber) or let them go', () => {
    expect(endingOf(won('yielded'), true)).toBe('loot')
    expect(endingOf(won('yielded'), false)).toBe('continue')
    expect(settle(won('yielded'), 'take')).toEqual({ pirate: 'robbed', gain: TUNING.pirates.cargo, lose: false, wake: false })
    expect(settle(won('yielded'), 'letgo')).toEqual({ pirate: 'spared', gain: 0, lose: false, wake: false })
    expect(settle(won('yielded')).gain).toBe(0)
  })
  it('a draw: the pirate flees, nothing else', () => {
    expect(settle({ winner: null, how: 'drawn' })).toEqual({ pirate: 'drawn', gain: 0, lose: false, wake: false })
    expect(endingOf({ winner: null, how: 'drawn' }, true)).toBe('continue')
  })
  it('a loss (yielding or a sunk hull): the timber is lost, the player wakes at a village; never anything else', () => {
    for (const how of ['sunk', 'yielded'] as const) { expect(settle(lost(how))).toEqual({ pirate: 'won', gain: 0, lose: true, wake: true }); expect(endingOf(lost(how), true)).toBe('continue') }
    expect(timberAfterLoss()).toBe(0)
  })
  it('the timber after the ends: robbed cargo is loaded into the hold up to its cap; a loss empties it', () => {
    const p = newDockProgress()
    let n = 0
    while (n < TUNING.pirates.cargo && loadTimber(p, 2)) n++
    expect(p.timber).toBe(Math.min(n, 2))
    p.timber = timberAfterLoss()
    expect(p.timber).toBe(0)
  })
  it('a played fight ends in exactly one of these outcomes (the rules agree with the table)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = newBattle(seed, 'pirateMedium')
      for (let i = 0; i < 60 && !s.over; i++) { for (const part of ['hull', 'hull'] as const) applyAction(s, { kind: 'fire', part }); endPlayerTurn(s) }
      expect(s.over, `seed ${seed}`).toBeDefined()
      const e = settle(s.over!, 'take')
      expect(e.wake).toBe(s.over!.winner === 'enemy')
    }
  })
})

describe('where the player wakes', () => {
  it('the last FOUND village that has a dock, else the home village', () => {
    const docks = [1, 0, 2, 0, 1]
    expect(wakeVillage([0, 2, 4], (i) => docks[i]!)).toBe(4)
    expect(wakeVillage([0, 4, 3], (i) => docks[i]!)).toBe(4) // (3 has no dock; 4 was found before it)
    expect(wakeVillage([0, 1], (i) => docks[i]!)).toBe(0)
    expect(wakeVillage([1, 3], () => 0)).toBe(0)
    expect(wakeVillage([], () => 0)).toBe(0)
  })
})

describe('the wake dock', () => {
  it('is the first built slot no trade ship claims, else the first', () => {
    expect(wakeSlot([0, 1, 2], new Set())).toBe(0)
    expect(wakeSlot([0, 1, 2], new Set([0]))).toBe(1)
    expect(wakeSlot([0, 1], new Set([0, 1]))).toBe(0)
    expect(wakeSlot([], new Set())).toBe(0)
  })
})

describe('the fade of a loss', () => {
  it('goes to black, holds, comes back; the world changes while it is black', () => {
    const F = TUNING.pirates.fade
    expect(fadeAlpha(0)).toBe(0)
    expect(fadeAlpha(F.out)).toBe(1)
    expect(fadeAlpha(fadeSwitchAt())).toBe(1)
    expect(fadeAlpha(F.out + F.hold)).toBeCloseTo(1, 6)
    expect(fadeAlpha(fadeLength())).toBeCloseTo(0, 6)
    let prev = 0
    for (let t = 0; t <= F.out; t += 0.05) { const a = fadeAlpha(t); expect(a).toBeGreaterThanOrEqual(prev - 1e-9); prev = a }
    expect(fadeSwitchAt()).toBeGreaterThanOrEqual(F.out); expect(fadeSwitchAt()).toBeLessThanOrEqual(F.out + F.hold)
  })
})

describe('the saved fight', () => {
  const stage = stageFor({ x: 12.34, z: -56.78 }, { x: 40, z: -50 })
  it('has its own key per seed', () => {
    expect(battleKey(7)).toBe('shifting-sands:battle:v1:seed7')
    expect(battleKey(7)).not.toBe(battleKey(8))
  })
  it('round-trips the pirate, the stage and the whole state of the fight', () => {
    const s = newBattle(5, 'pirateSmall', 9)
    applyAction(s, { kind: 'fire', part: 'sails' })
    const back = decodeFight(encodeFight({ pirate: 2, stage, battle: s }), 1e5)!
    expect(back).toBeDefined()
    expect(back.pirate).toBe(2)
    expect(back.battle).toEqual(s)
    expect(back.stage.player.x).toBeCloseTo(stage.player.x, 1); expect(back.stage.enemy.z).toBeCloseTo(stage.enemy.z, 1); expect(back.stage.enemy.heading).toBeCloseTo(stage.enemy.heading, 1)
  })
  it('a reload at the player\'s turn neither escapes the fight nor re-rolls it: the saved dice counter gives the very same shot', () => {
    const run = newRun(77, 'pirateMedium')
    playerAct(run, { kind: 'fire', part: 'hull' }) // the save is written right after the action
    const saved = decodeFight(encodeFight({ pirate: 0, stage, battle: run.s }), 1e5)!.battle
    const a = structuredClone(saved), b = structuredClone(run.s)
    expect(roll(a)).toBe(roll(b))
    // the fight goes on to the same end from the saved state as from the live one
    const play = (st: typeof a): string => { for (let i = 0; i < 80 && !st.over; i++) { applyAction(st, { kind: 'fire', part: 'hull' }); endPlayerTurn(st) } return JSON.stringify(st) }
    expect(play(structuredClone(saved))).toBe(play(structuredClone(run.s)))
  })
  it('a fight that is over is saved as over (the outcome screen comes back after a reload)', () => {
    const s = newBattle(5, 'pirateSmall'); s.over = { winner: 'player', how: 'yielded' }
    expect(decodeFight(encodeFight({ pirate: 0, stage, battle: s }), 1e5)!.battle.over).toEqual({ winner: 'player', how: 'yielded' })
  })
  it('rejects anything else: nothing, junk, another version, a negative pirate, a place outside the world, a broken fight', () => {
    const good = encodeFight({ pirate: 0, stage, battle: newBattle(5, 'pirateSmall') }), a = JSON.parse(good) as unknown[]
    expect(decodeFight(good, 1e5)).toBeDefined()
    for (const bad of [null, undefined, '', 'x', '[]', JSON.stringify([2, ...a.slice(1)]), JSON.stringify([1, -1, ...a.slice(2)]), JSON.stringify([1, a[1], 1e9, ...a.slice(3)]), JSON.stringify([1, ...a.slice(1, 8), 'nope']), JSON.stringify([1, ...a.slice(1, 8)]), JSON.stringify([1, ...a.slice(1, 8), 5])]) expect(decodeFight(bad as string | null | undefined, 1e5), String(bad)).toBeUndefined()
  })
})

describe('the wiring in main.ts (free sailing only: nothing is saved in Utopia or in a test scene)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('every write of the pirates, the fight and the hull is behind `persistent`, which is false in Utopia and in scenes', () => {
    expect(src).toMatch(/persistent = !sc && world !== undefined && !UTOPIA/)
    for (const m of src.matchAll(/.*\bsavePirates\(.*/g)) if (!m[0].includes('import ')) expect(m[0]).toMatch(/persistent/)
    expect(src).toMatch(/function saveFightNow\(\): void \{\n  if \(!persistent \|\| !world/) // (saveFight( is called only there)
    expect([...src.matchAll(/\bsaveFight\(/g)].length).toBe(1) // (that one call)
    expect(src).toMatch(/pendingFight = !next && persistent && world \? loadFight/)
    expect(src).toMatch(/\(persistent \? loadPirates\(/)
    expect(src).toMatch(/saveRun\(world\.seed,[^\n]*playerHull\)/)
  })
  it('Reset everything clears the pirates and the saved fight', () => {
    expect(src).toMatch(/clearPirates\(seed\), clearFight\(seed\), clearScatter\(seed\), clearPurse\(seed\), clearStorms\(seed\), clearFinds\(seed\), clearStory\(seed\)\]\.every\(Boolean\)/) // (Q439 / Q440 storms and finds too)
  })
  it('a scene with a Standoff of its own keeps the Again screen (the world resolution is for free sailing only)', () => {
    expect(src).toMatch(/if \(again && b\.pirate && !SCENE\)/)
    expect(src).toMatch(/if \(again && SCENE\) \{ loadScene\(SCENE\)/)
  })
  it('the loot and the pirates are saved together at once; a loss keeps its fight save until the wake, so a reload in the fade meets the loss again', () => {
    const resolve = src.slice(src.indexOf('function resolveBattle'), src.indexOf('function wakeUp'))
    expect(resolve).toMatch(/savePiratesNow\(\)/)
    expect(resolve.indexOf('saveDockProgressNow()')).toBeLessThan(resolve.indexOf('savePiratesNow()'))
    expect(resolve.indexOf('savePiratesNow()')).toBeLessThan(resolve.indexOf('if (st.wake)'))
    expect(resolve.indexOf('if (st.wake)')).toBeLessThan(resolve.indexOf('clearFight('))
    const wake = src.slice(src.indexOf('function wakeUp'), src.indexOf('function repairHull'))
    expect(wake.indexOf('clearFight(')).toBeGreaterThan(-1)
    expect(wake.indexOf('clearFight(')).toBeLessThan(wake.indexOf('saveRunNow()'))
    expect(src).toMatch(/saveDockProgressNow\(\); savePiratesNow\(\); notify\(`\$\{battleText\('salvaged'/)
  })
})

describe('the crew in a Standoff (Q395)', () => {
  it('the player\'s crew is the crew aboard: fewer crew means fewer Actions (never under 1), none at all still fights', () => {
    expect(newBattle(1, 'pirateMedium').ships.player.crew).toBe(TUNING.tiers.ship.work)
    const two = newBattle(1, 'pirateMedium', undefined, 2), none = newBattle(1, 'pirateMedium', undefined, 0)
    expect(two.ships.player.crew).toBe(2); expect(two.ships.player.crewMax).toBe(TUNING.tiers.ship.work)
    expect(none.ships.player.crew).toBe(0); expect(none.orders).toBeGreaterThanOrEqual(1); expect(none.orders).toBeLessThanOrEqual(newBattle(1, 'pirateMedium').orders)
    expect(newBattle(1, 'pirateMedium', undefined, 99).ships.player.crew).toBe(TUNING.tiers.ship.work)
    expect(newRun(1, 'pirateMedium', undefined, undefined, 1).s.ships.player.crew).toBe(1)
    const r = newRun(1, 'pirateMedium', undefined, undefined, 0)
    expect(playerAct(r, { kind: 'fire', part: 'hull' }).ok).toBe(true) // (the fight is played with nobody aboard)
  })
})

describe('the wiring of the scatter and the scene in main.ts (Q395)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the scattered state is saved only with the rescue (behind persistent), loaded per seed and cleared by Reset everything', () => {
    expect([...src.matchAll(/\bsaveScatter\(/g)].length).toBe(1)
    expect(src).toMatch(/const saveRescueNow = \(\): void => \{ if \(persistent && world\) \{ saveRescue\([^\n]*saveScatter\(/)
    expect(src).toMatch(/scatter = persistent && world \? loadScatter\(/)
    expect(src).toMatch(/clearScatter\(seed\), clearPurse\(seed\), clearStorms\(seed\), clearFinds\(seed\), clearStory\(seed\)\]\.every\(Boolean\)/) // (Q439 / Q440 storms and finds too)
  })
  it('a loss decides who is scattered when it starts and applies it at the wake (under the black); the Standoff takes the crew aboard', () => {
    const resolve = src.slice(src.indexOf('function startLoss'), src.indexOf('function applyLoss')), wake = src.slice(src.indexOf('function wakeUp'), src.indexOf('function stepOutScene'))
    expect(resolve).toMatch(/scatterPeople\(/)
    expect(wake).toMatch(/applyLoss\(sc\?\.loss/)
    expect(src).toMatch(/newRun\([^\n]*playerHull, aboardCrew\(\)\.length, playerVessel\)/)
  })
})

// Q376: the Standoff on screen: the selection (src/sim/battleUi.ts) and the played run (src/sim/battleRun.ts): the screen's state follows the show, skipping keeps the truth, a whole fight reaches an end.
import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/sim/tuning.ts'
import { newBattle, type BattleState } from '../src/sim/battle.ts'
import { aimable, newBattleUi, pickUi, stepUi, type UiInput } from '../src/sim/battleUi.ts'
import { SCENES, sceneBattle, sceneByName, sceneStart } from '../src/sim/testScenes.ts'
import { applyVisual, beatLine, captionOf, newRun, partCondition, playerAct, playerEnd, reasonText, stepRun } from '../src/sim/battleRun.ts'

const NO: UiInput = { part: 0, action: 0, select: false, back: false, endTurn: false }
const press = (o: Partial<UiInput>): UiInput => ({ ...NO, ...o })

describe('the Sighting selection', () => {
  it('D-pad up / down cycle the parts that can be aimed at, left / right the actions', () => {
    const s = newBattle(1, 'pirateMedium'), ui = newBattleUi()
    expect(aimable(s)).toEqual(['hull', 'sails', 'gun', 'crew'])
    stepUi(ui, s, press({ part: 1 })); expect(ui.part).toBe('sails')
    stepUi(ui, s, press({ part: -1 })); stepUi(ui, s, press({ part: -1 })); expect(ui.part).toBe('crew') // (wraps)
    stepUi(ui, s, press({ action: 1 })); expect(ui.action).toBe('brace')
    stepUi(ui, s, press({ action: -1 })); stepUi(ui, s, press({ action: -1 })); expect(ui.action).toBe('yield')
  })
  it('a part that is gone is skipped, and the aim moves off it', () => {
    const s = newBattle(1, 'pirateSmall'), ui = newBattleUi()
    s.ships.enemy.sailHp = [0]
    expect(aimable(s)).not.toContain('sails')
    ui.part = 'sails'
    stepUi(ui, s, NO); expect(ui.part).toBe('hull')
  })
  it('Cross does the chosen action; Fire carries the aimed part; Yield asks first', () => {
    const s = newBattle(1, 'pirateMedium'), ui = newBattleUi()
    ui.part = 'gun'
    expect(stepUi(ui, s, press({ select: true }))).toEqual({ kind: 'do', action: { kind: 'fire', part: 'gun' } })
    ui.action = 'yield'
    expect(stepUi(ui, s, press({ select: true }))).toEqual({ kind: 'none' }); expect(ui.confirm).toBe(true)
    expect(stepUi(ui, s, press({ back: true }))).toEqual({ kind: 'none' }); expect(ui.confirm).toBe(false)
    stepUi(ui, s, press({ select: true })); expect(stepUi(ui, s, press({ select: true }))).toEqual({ kind: 'do', action: { kind: 'yield' } })
    expect(stepUi(ui, s, press({ endTurn: true }))).toEqual({ kind: 'endTurn' })
  })
  it('touch: the first tap on a label aims, the second fires; a mouse click fires at once; action buttons act at once', () => {
    const s = newBattle(1, 'pirateMedium'), ui = newBattleUi()
    expect(pickUi(ui, s, { kind: 'label', part: 'hull' })).toEqual({ kind: 'none' }) // (hull was already aimed, but a tap has not armed it)
    expect(pickUi(ui, s, { kind: 'label', part: 'hull' })).toEqual({ kind: 'do', action: { kind: 'fire', part: 'hull' } })
    expect(pickUi(ui, s, { kind: 'label', part: 'sails' })).toEqual({ kind: 'none' }); expect(ui.part).toBe('sails')
    expect(pickUi(ui, s, { kind: 'label', part: 'crew' }, true)).toEqual({ kind: 'do', action: { kind: 'fire', part: 'crew' } })
    expect(pickUi(ui, s, { kind: 'action', action: 'brace' })).toEqual({ kind: 'do', action: { kind: 'brace' } })
    expect(pickUi(ui, s, { kind: 'action', action: 'yield' })).toEqual({ kind: 'none' }); expect(ui.confirm).toBe(true)
    expect(pickUi(ui, s, { kind: 'no' })).toEqual({ kind: 'none' }); expect(ui.confirm).toBe(false)
  })
})

/** Plays a run to its end the way a player would: fire at the hull while orders last, end the turn. */
function playOut(run: ReturnType<typeof newRun>, skipEvery = false): number {
  let turns = 0
  for (let guard = 0; run.phase !== 'over' && guard < 5000; guard++) {
    if (run.phase === 'aim') {
      if (!playerAct(run, { kind: 'fire', part: 'hull' }).ok) { playerEnd(run); turns++ }
    } else stepRun(run, 1 / 60, skipEvery)
  }
  return turns
}

describe('the played run', () => {
  it('the screen keeps the old state until the ball lands, then follows; at the end of the show it equals the truth', () => {
    const run = newRun(7, 'pirateMedium')
    const before = run.shown.ships.enemy.hull
    expect(playerAct(run, { kind: 'fire', part: 'hull' }).ok).toBe(true)
    expect(run.phase).toBe('show')
    const shot = run.show!.beats[0]!.event
    stepRun(run, 0.1)
    expect(run.shown.ships.enemy.hull).toBe(before) // (flying)
    expect(run.shown.orders).toBe(run.s.orders) // (spent at once)
    let impacts = 0
    for (let i = 0; i < 600 && (run.phase as string) === 'show'; i++) impacts += stepRun(run, 1 / 60).impacts.length
    expect(impacts).toBe(1)
    expect(run.phase).toBe('aim')
    expect(run.shown).toEqual(run.s)
    expect(shot.kind).toBe('shot')
  })
  it('a refused action says why and changes nothing', () => {
    const run = newRun(7, 'pirateMedium'), snap = JSON.stringify(run.s)
    playerAct(run, { kind: 'fire', part: 'hull' }); while ((run.phase as string) === 'show') stepRun(run, 0.1)
    playerAct(run, { kind: 'fire', part: 'hull' }); while ((run.phase as string) === 'show') stepRun(run, 0.1)
    const r = playerAct(run, { kind: 'fire', part: 'hull' }) // (both guns fired)
    expect(r.ok).toBe(false)
    expect(r.ok === false && reasonText(r.reason)).toMatch(/gun|orders/i)
    expect(snap).not.toBe(JSON.stringify(run.s))
    expect(playerAct(newRun(1, 'pirateMedium'), { kind: 'patch' })).toEqual({ ok: false, reason: 'full' })
  })
  it('no input while the shots play', () => {
    const run = newRun(7, 'pirateMedium')
    playerAct(run, { kind: 'brace' })
    expect(playerAct(run, { kind: 'brace' })).toMatchObject({ ok: false })
    playerEnd(run); expect(run.show!.beats.length).toBe(1) // (ignored: still the brace)
  })
  it('skipping the show keeps the truth and reports no effects to play', () => {
    const run = newRun(3, 'pirateMedium')
    playerAct(run, { kind: 'fire', part: 'hull' })
    const r = stepRun(run, 1 / 60, true)
    expect(r.skipped).toBe(true)
    expect(run.phase).toBe('aim')
    expect(run.shown).toEqual(run.s)
  })
  it('a whole fight, watched or skipped, ends with an outcome and the same result', () => {
    const a = newRun(11, 'pirateMedium'), b = newRun(11, 'pirateMedium')
    playOut(a); playOut(b, true)
    expect(a.phase).toBe('over'); expect(b.phase).toBe('over')
    expect(a.s.over).toBeDefined()
    expect(a.s.over).toEqual(b.s.over)
    expect(a.shown).toEqual(a.s)
    expect(captionOf(a).length).toBeGreaterThan(3)
  })
  it('seeds from a prepared state (near-win / near-loss) start where it left off', () => {
    const s: BattleState = newBattle(5, 'pirateSmall'); s.ships.enemy.hull = 1
    const run = newRun(5, 'pirateSmall', s)
    expect(run.phase).toBe('aim'); expect(partCondition(run.shown, 'enemy', 'hull')).toBeCloseTo(1 / 6)
  })
  it('a ship that sinks is noted with the time', () => {
    const s = newBattle(5, 'pirateSmall'); s.ships.enemy.hull = 1; s.ships.enemy.morale = 6
    const run = newRun(5, 'pirateSmall', s)
    for (let i = 0; i < 2000 && run.phase !== 'over'; i++) { if (run.phase === 'aim') { if (!playerAct(run, { kind: 'fire', part: 'hull' }).ok) playerEnd(run) } else stepRun(run, 0.2) }
    expect(run.s.over?.winner).toBe('player')
    expect(run.sunk?.side).toBe('enemy')
  })
})

describe('the battle scenes', () => {
  it('battle, battle-near-win and battle-near-loss exist, open a Standoff against a pirate, and start the ship stopped at noon', () => {
    for (const n of ['battle', 'battle-near-win', 'battle-near-loss']) {
      const sc = sceneByName(n)!
      expect(SCENES.map((x) => x.name)).toContain(n)
      const st = sceneBattle(sc)!
      expect(st.kind).toBe('pirateMedium'); expect(st.turn).toBe('player')
      expect(Math.abs(sceneStart(sc).vx)).toBe(0)
    }
    expect(sceneBattle(sceneByName('battle')!)!.ships.enemy.hull).toBe(10)
    expect(sceneBattle(sceneByName('battle-near-win')!)!.ships.enemy.hull).toBe(3)
    expect(sceneBattle(sceneByName('battle-near-loss')!)!.ships.player.hull).toBe(3)
    expect(sceneBattle(sceneByName('noon')!)).toBeUndefined()
  })
  it('the win scene is won by one good hull shot, the loss scene can be lost by ending the turn', () => {
    const win = newRun(11, 'pirateMedium', sceneBattle(sceneByName('battle-near-win')!)!)
    for (let i = 0; i < 6 && win.phase !== 'over'; i++) { while (win.phase === 'aim' && playerAct(win, { kind: 'fire', part: 'hull' }).ok) { while ((win.phase as string) === 'show') stepRun(win, 0.1) } if (win.phase === 'aim') playerEnd(win); while ((win.phase as string) === 'show') stepRun(win, 0.1) }
    expect(win.s.over?.winner).toBe('player')
    const lose = newRun(11, 'pirateMedium', sceneBattle(sceneByName('battle-near-loss')!)!)
    for (let i = 0; i < 12 && lose.phase !== 'over'; i++) { playerEnd(lose); while ((lose.phase as string) === 'show') stepRun(lose, 0.1) }
    expect(lose.s.over?.winner).toBe('enemy')
  })
  it('events change the screen copy the way the rules do, and have words', () => {
    const s = newBattle(1, 'pirateMedium')
    applyVisual(s, { kind: 'shot', by: 'player', part: 'hull', gun: 0, chance: 80, hit: true, crit: false, damage: 3 })
    expect(s.ships.enemy.hull).toBe(7)
    applyVisual(s, { kind: 'shot', by: 'player', part: 'sails', gun: 1, chance: 65, hit: true, crit: false, damage: 1, effect: 'sailTorn', sail: 0 })
    expect(s.ships.enemy.sailHp[0]).toBe(TUNING.battle.sailHp - 1)
    applyVisual(s, { kind: 'shot', by: 'enemy', part: 'crew', gun: 0, chance: 50, hit: true, crit: false, damage: 1, effect: 'crewOverboard' })
    expect(s.ships.player.crew).toBe(2)
    applyVisual(s, { kind: 'shot', by: 'enemy', part: 'hull', gun: 0, chance: 80, hit: false, crit: false, damage: 0 })
    expect(s.ships.player.hull).toBe(12)
    for (const e of [{ kind: 'shot', by: 'player', part: 'gun', gun: 0, chance: 45, hit: true, crit: false, damage: 1, effect: 'gunSilenced' }, { kind: 'brace', by: 'player' }, { kind: 'hail', by: 'player', chance: 10, success: false }] as const) expect(beatLine(e).length).toBeGreaterThan(3)
  })
})

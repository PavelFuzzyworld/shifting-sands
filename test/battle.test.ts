// Q376: the Standoff rules (src/sim/battle.ts): turn order, orders, the four parts, hit chances, Brace / Patch / Hail / Yield, endings, determinism, the save text and the no-stalemate autoplay.
import { describe, expect, it } from 'vitest'
import { PARTS, aiTurn, applyAction, canAct, decodeBattle, encodeBattle, endPlayerTurn, enemyPlan, hailChance, wouldYield, hitChance, newBattle, ordersOf, roll, shotsReady, sailsLost, targetsOf, type BattleEvent, type BattleState, type Part } from '../src/sim/battle.ts'
import { BATTLE_TEXT, battleText } from '../src/content/battle.ts'
import { TUNING } from '../src/sim/tuning.ts'

const shots = (ev: BattleEvent[]) => ev.filter((e): e is BattleEvent & { kind: 'shot' } => e.kind === 'shot')
const fire = (s: BattleState, part: Part) => applyAction(s, { kind: 'fire', part })
/** The first seed at which the player's shot at `part` hits (or misses). */
const seedWhere = (part: Part, hit: boolean, setup: (s: BattleState) => void = () => {}): number => {
  for (let seed = 1; seed < 500; seed++) { const s = newBattle(seed, 'pirateMedium'); setup(s); const e = shots(fire(s, part).events)[0]!; if (e.hit === hit) return seed }
  throw new Error('no seed')
}

describe('a new Standoff', () => {
  it('starts on the player\'s turn with the tuned stats: player 12 hull / 4 orders / 10 morale / 1 gun per side (Q497: one gun spot per side), medium pirate 10 / 4 / 8, small pirate fewer', () => {
    const s = newBattle(1, 'pirateMedium')
    expect(s.turn).toBe('player'); expect(s.turnNo).toBe(1); expect(s.orders).toBe(4); expect(s.over).toBeUndefined()
    expect(s.ships.player).toMatchObject({ hull: 12, hullMax: 12, morale: 10, gunsMax: 1, guns: 1, crew: 3, ordersBase: 4 })
    expect(s.ships.player.sailHp).toEqual([TUNING.battle.sailHp, TUNING.battle.sailHp])
    expect(s.ships.enemy).toMatchObject({ hull: 10, morale: 8, gunsMax: 1, crew: 3, ordersBase: 4 })
    expect(s.ships.enemy.sailHp).toHaveLength(2)
    const sm = newBattle(1, 'pirateSmall')
    expect(sm.ships.enemy.gunsMax).toBe(1); expect(sm.ships.enemy.crew).toBe(2); expect(sm.ships.enemy.sailHp).toHaveLength(1); expect(sm.ships.enemy.hull).toBeLessThan(10)
  })
  it('only a pirate hull can be fought', () => {
    expect(() => newBattle(1, 'cargoA')).toThrow()
  })
  it('every number is in TUNING.battle and every word in the content file', () => {
    expect(TUNING.battle).toMatchObject({ playerOrders: 4, playerMorale: 10, sailSlow: 0.4 }); expect(TUNING.tiers.ship).toMatchObject({ hull: 12, gunsPerSide: 1, work: 3 }) // (the player's ship is its tier's row, Q497)
    expect(BATTLE_TEXT.title).toBe('Standoff'); expect(BATTLE_TEXT.sighting).toBe('Sighting'); expect(BATTLE_TEXT.orders).toBe('Actions'); expect(BATTLE_TEXT.yieldFree).toBe('Yield (free)') // (Q399)
    expect(battleText('chance', { part: BATTLE_TEXT.partSails, pct: 64 })).toBe('SAILS 64%')
  })
})

describe('turn order and orders', () => {
  it('the player goes first and the enemy always acts after the player, then it is the player\'s turn again', () => {
    const s = newBattle(7, 'pirateMedium')
    fire(s, 'hull')
    const ev = endPlayerTurn(s)
    expect(ev[0]).toEqual({ kind: 'turn', side: 'enemy', turnNo: 1 })
    expect(ev.filter((e) => 'by' in e && e.by === 'enemy').length).toBeGreaterThan(0)
    expect(ev.some((e) => 'by' in e && e.by === 'player')).toBe(false) // (nothing of the player's after it ends its turn)
    if (!s.over) { expect(s.turn).toBe('player'); expect(s.turnNo).toBe(2); expect(ev[ev.length - 1]).toMatchObject({ kind: 'turn', side: 'player', turnNo: 2 }) }
  })
  it('the player cannot act on the enemy\'s turn and the enemy cannot act on the player\'s', () => {
    const s = newBattle(7, 'pirateMedium')
    expect(applyAction(s, { kind: 'fire', part: 'hull' }, 'enemy')).toMatchObject({ ok: false, reason: 'notYourTurn' })
    expect(canAct(s, { kind: 'brace' }, 'enemy')).toEqual({ ok: false, reason: 'notYourTurn' })
    expect(s.rolls).toBe(0)
  })
  it('Fire costs 2 orders and each gun fires once a turn: one gun = one shot a turn (Q497), then no gun; with 3 guns set up explicitly the orders run out first', () => {
    const s = newBattle(3, 'pirateMedium')
    expect(fire(s, 'hull').ok).toBe(true); expect(s.orders).toBe(2); expect(shotsReady(s.ships.player)).toBe(0)
    expect(fire(s, 'hull')).toMatchObject({ ok: false, reason: 'noGun', events: [] })
    const u = newBattle(3, 'pirateMedium'); u.ships.player.guns = 2; u.ships.player.gunsMax = 2
    expect(fire(u, 'hull').ok).toBe(true); expect(fire(u, 'hull').ok).toBe(true); expect(u.orders).toBe(0)
    const t = newBattle(3, 'pirateMedium'); t.ships.player.guns = 3 as number; t.ships.player.gunsMax = 3; t.orders = 3
    fire(t, 'hull'); expect(fire(t, 'hull')).toMatchObject({ ok: false, reason: 'noOrders' })
  })
  it('refuses a part that is not there; Brace costs 1, Patch 2 and works once a turn up to full hull; Yield and End turn are free', () => {
    const s = newBattle(3, 'pirateMedium')
    s.ships.enemy.guns = 0
    expect(canAct(s, { kind: 'fire', part: 'gun' })).toEqual({ ok: false, reason: 'noTarget' })
    expect(canAct(s, { kind: 'fire' })).toEqual({ ok: false, reason: 'noTarget' })
    expect(targetsOf(s)).toEqual(['hull', 'sails', 'crew'])
    expect(canAct(s, { kind: 'patch' })).toEqual({ ok: false, reason: 'full' })
    s.ships.player.hull = 9
    expect(applyAction(s, { kind: 'patch' }).events[0]).toEqual({ kind: 'patch', by: 'player', healed: 2 }); expect(s.ships.player.hull).toBe(11); expect(s.orders).toBe(2)
    expect(canAct(s, { kind: 'patch' })).toEqual({ ok: false, reason: 'patched' })
    applyAction(s, { kind: 'brace' }); expect(s.orders).toBe(1)
    expect(canAct(s, { kind: 'endTurn' }).ok).toBe(true); expect(canAct(s, { kind: 'yield' }).ok).toBe(true)
    s.orders = 0
    expect(canAct(s, { kind: 'brace' })).toEqual({ ok: false, reason: 'noOrders' })
  })
  it('Patch never heals past the full hull', () => {
    const s = newBattle(3, 'pirateMedium'); s.ships.player.hull = 11
    expect(applyAction(s, { kind: 'patch' }).events[0]).toMatchObject({ healed: 1 }); expect(s.ships.player.hull).toBe(12)
  })
})

describe('the parts and the chances', () => {
  it('hit chance = the part\'s base + 10 per lost sail of the target - 15 for a braced target, clamped to 5..95', () => {
    const s = newBattle(1, 'pirateMedium'), K = TUNING.battle
    for (const p of PARTS) expect(hitChance(s, 'player', p)).toBe(K.hit[p])
    s.ships.enemy.sailHp[0] = 0
    expect(sailsLost(s.ships.enemy)).toBe(1); expect(hitChance(s, 'player', 'gun')).toBe(K.hit.gun + 10)
    s.ships.enemy.braced = true; expect(hitChance(s, 'player', 'gun')).toBe(K.hit.gun - 5)
    s.ships.enemy.sailHp[1] = 0; expect(hitChance(s, 'player', 'hull')).toBe(K.hit.hull + 20 - 15)
    expect(hitChance(s, 'enemy', 'hull')).toBe(K.hit.hull) // (the player's ship is untouched)
    s.ships.player.sailHp = [0, 0, 0, 0, 0, 0, 0, 0]; expect(hitChance(s, 'enemy', 'hull')).toBe(95)
    s.ships.enemy.sailHp = [2, 2]; s.ships.enemy.braced = true; expect(hitChance(s, 'player', 'gun')).toBe(30)
  })
  it('a hull hit does 3 (5 on a crit), costs the target 1 morale and sinks it at 0; the fight ends with the shooter winning', () => {
    const seed = seedWhere('hull', true), s = newBattle(seed, 'pirateMedium')
    const e = shots(fire(s, 'hull').events)[0]!
    expect(e.damage).toBe(e.crit ? 5 : 3); expect(s.ships.enemy.hull).toBe(10 - e.damage); expect(s.ships.enemy.morale).toBe(7)
    const k = seedWhere('hull', true, (x) => { x.ships.enemy.hull = 2 }), t = newBattle(k, 'pirateMedium'); t.ships.enemy.hull = 2
    const ev = fire(t, 'hull').events
    expect(t.ships.enemy.hull).toBe(0); expect(t.over).toEqual({ winner: 'player', how: 'sunk' }); expect(ev[ev.length - 1]).toMatchObject({ kind: 'end' })
    expect(shots(ev)[0]!.effect).toBe('sunk')
    expect(applyAction(t, { kind: 'brace' })).toMatchObject({ ok: false, reason: 'over' })
    expect(endPlayerTurn(t)).toEqual([])
  })
  it('crits happen sometimes but not always', () => {
    let crits = 0, hits = 0
    for (let seed = 1; seed < 400; seed++) { const e = shots(fire(newBattle(seed, 'pirateMedium'), 'hull').events)[0]!; if (e.hit) { hits++; if (e.crit) crits++ } }
    expect(crits).toBeGreaterThan(0); expect(crits).toBeLessThan(hits / 2)
  })
  it('a sail hit tears a sail (2 hp each), the second hit loses it, and a lost sail makes the ship easier to hit', () => {
    const s = newBattle(1, 'pirateMedium'), seed = seedWhere('sails', true)
    const a = newBattle(seed, 'pirateMedium')
    expect(shots(fire(a, 'sails').events)[0]).toMatchObject({ hit: true, effect: 'sailTorn', sail: 0 }); expect(a.ships.enemy.sailHp).toEqual([1, 2])
    a.ships.enemy.sailHp[0] = 1
    for (let i = 0; i < 40 && a.ships.enemy.sailHp[0]! > 0; i++) { a.orders = 4; a.ships.player.fired = 0; fire(a, 'sails') }
    expect(a.ships.enemy.sailHp[0]).toBe(0); expect(hitChance(a, 'player', 'hull')).toBe(TUNING.battle.hit.hull + 10)
    expect(s.ships.enemy.sailHp).toEqual([2, 2])
  })
  it('a gun hit silences one gun; a crew hit sends one overboard (-2 morale) and every 2 lost crew take an order off the next turn', () => {
    const g = newBattle(seedWhere('gun', true), 'pirateMedium')
    expect(shots(fire(g, 'gun').events)[0]).toMatchObject({ hit: true, effect: 'gunSilenced' }); expect(g.ships.enemy.guns).toBe(0) // (one gun a side: the only one)
    const c = newBattle(seedWhere('crew', true), 'pirateMedium')
    expect(shots(fire(c, 'crew').events)[0]).toMatchObject({ hit: true, effect: 'crewOverboard' }); expect(c.ships.enemy.crew).toBe(2); expect(c.ships.enemy.morale).toBe(6)
    expect(ordersOf(c.ships.enemy)).toBe(4); c.ships.enemy.crew = 1; expect(ordersOf(c.ships.enemy)).toBe(3); c.ships.enemy.crew = 0; expect(ordersOf(c.ships.enemy)).toBe(3)
    const p = newBattle(1, 'pirateMedium'); p.ships.player.crew = 1; expect(ordersOf(p.ships.player)).toBe(3)
    p.ships.player.ordersBase = 1; p.ships.player.crew = 0; expect(ordersOf(p.ships.player)).toBe(1) // (never under 1)
  })
  it('lost crew shorten the next turn of that side', () => {
    const s = newBattle(5, 'pirateMedium'); s.ships.player.crew = 1
    const ev = endPlayerTurn(s)
    if (!s.over) { expect(s.orders).toBe(3); expect(ev[ev.length - 1]).toMatchObject({ kind: 'turn', side: 'player' }) }
  })
})

describe('Brace, Hail, Yield', () => {
  it('Brace cuts the enemy\'s chance to hit until the player\'s next turn begins', () => {
    const s = newBattle(2, 'pirateMedium')
    const before = hitChance(s, 'enemy', 'hull')
    applyAction(s, { kind: 'brace' }); expect(hitChance(s, 'enemy', 'hull')).toBe(before - 15)
    const ev = endPlayerTurn(s)
    expect(shots(ev).filter((e) => e.by === 'enemy').every((e) => e.chance === TUNING.battle.hit[e.part] - 15)).toBe(true)
    if (!s.over) expect(s.ships.player.braced).toBe(false)
  })
  it('Q397: a Hail always works when they would give up on their own turn (low morale, a broken hull, or no crew left); lost crew raise the chance; the player is never made to yield by its crew', () => {
    const s = newBattle(1, 'pirateMedium')
    s.ships.enemy.morale = TUNING.battle.yieldMorale; expect(wouldYield(s, 'enemy')).toBe(true); expect(hailChance(s, 'player')).toBe(100)
    const c = newBattle(1, 'pirateMedium'), before = hailChance(c, 'player')
    c.ships.enemy.crew = 1; expect(hailChance(c, 'player')).toBeGreaterThan(before)
    c.ships.enemy.crew = 0; expect(wouldYield(c, 'enemy')).toBe(true); expect(hailChance(c, 'player')).toBe(100)
    expect(enemyPlan({ ...c, turn: 'enemy' })).toEqual([{ kind: 'yield' }])
    for (let seed = 1; seed < 30; seed++) { const t = newBattle(seed, 'pirateMedium'); t.ships.enemy.crew = 0; expect(applyAction(t, { kind: 'hail' }).ok).toBe(true); expect(t.over).toEqual({ winner: 'player', how: 'yielded' }) }
    const p = newBattle(1, 'pirateMedium'); p.ships.player.crew = 0; expect(wouldYield(p, 'player')).toBe(false)
  })
  it('Hail: no chance worth much at full strength, a lot when their morale and hull are gone; it ends the fight with the player winning when it works', () => {
    const s = newBattle(1, 'pirateMedium')
    const full = hailChance(s, 'player')
    s.ships.enemy.morale = 3; s.ships.enemy.hull = 4
    const low = hailChance(s, 'player')
    expect(full).toBe(TUNING.battle.hitMin); expect(low).toBeGreaterThan(60)
    s.ships.enemy.morale = 0; s.ships.enemy.hull = 1; expect(hailChance(s, 'player')).toBe(100) // (Q397: they would give up on their own turn: a Hail is certain)
    let won = 0, lost = 0
    for (let seed = 1; seed < 100; seed++) {
      const t = newBattle(seed, 'pirateMedium'); t.ships.enemy.morale = 3; t.ships.enemy.hull = 3 // (above the yield line: the Hail rolls)
      const ev = applyAction(t, { kind: 'hail' }).events
      expect(t.orders).toBe(3)
      if (t.over) { won++; expect(t.over).toEqual({ winner: 'player', how: 'yielded' }); expect(ev[0]).toMatchObject({ kind: 'hail', success: true }) } else { lost++; expect(ev).toHaveLength(1); expect(ev[0]).toMatchObject({ success: false }) }
    }
    expect(won).toBeGreaterThan(30); expect(lost).toBeGreaterThan(0)
  })
  it('Yield ends the fight at once with the pirates winning', () => {
    const s = newBattle(1, 'pirateMedium'), r = applyAction(s, { kind: 'yield' })
    expect(r.ok).toBe(true); expect(s.over).toEqual({ winner: 'enemy', how: 'yielded' }); expect(s.orders).toBe(4)
  })
  it('the pirates yield when their morale is gone (and not before), and brace when the hull is half gone', () => {
    const s = newBattle(1, 'pirateMedium'); s.turn = 'enemy'; s.orders = 4
    expect(enemyPlan(s).every((a) => a.kind === 'fire')).toBe(true); expect(enemyPlan(s)).toHaveLength(1) // (one gun, one shot)
    s.ships.enemy.hull = 5; expect(enemyPlan(s)[0]).toEqual({ kind: 'brace' })
    s.ships.enemy.morale = 2; expect(enemyPlan(s)).toEqual([{ kind: 'yield' }])
    const t = newBattle(1, 'pirateMedium'); t.turn = 'enemy'; t.ships.enemy.hull = 2; t.ships.enemy.morale = 8
    expect(enemyPlan(t)[0]).not.toEqual({ kind: 'yield' }); t.ships.enemy.morale = 4; expect(enemyPlan(t)).toEqual([{ kind: 'yield' }])
  })
  it('the player\'s own sinking ends the fight with the pirates winning; a surrendering pirate ends it during its turn', () => {
    const s = newBattle(1, 'pirateMedium'); s.ships.player.hull = 1; s.ships.player.sailHp = [0, 0]
    for (let i = 0; i < 20 && !s.over; i++) endPlayerTurn(s)
    expect(s.over).toEqual({ winner: 'enemy', how: 'sunk' })
    const t = newBattle(1, 'pirateMedium'); t.ships.enemy.morale = 1
    const ev = endPlayerTurn(t)
    expect(t.over).toEqual({ winner: 'player', how: 'yielded' }); expect(ev.some((e) => e.kind === 'yield')).toBe(true)
  })
  it('both ships without a gun end the fight as a draw', () => {
    const s = newBattle(1, 'pirateMedium'); s.ships.player.guns = 0; s.ships.enemy.guns = 0
    endPlayerTurn(s)
    expect(s.over).toEqual({ winner: null, how: 'drawn' })
  })
})

describe('determinism and the save text', () => {
  const play = (seed: number): { s: BattleState; ev: BattleEvent[] } => {
    const s = newBattle(seed, 'pirateMedium'), ev: BattleEvent[] = []
    for (let i = 0; i < 30 && !s.over; i++) { ev.push(...fire(s, 'hull').events, ...fire(s, 'crew').events, ...endPlayerTurn(s)) }
    return { s, ev }
  }
  it('the same seed replays exactly; the dice come from seed + counter', () => {
    expect(play(11)).toEqual(play(11))
    const a = newBattle(11, 'pirateMedium'), b = newBattle(11, 'pirateMedium')
    expect([roll(a), roll(a), roll(a)]).toEqual([roll(b), roll(b), roll(b)]); expect(a.rolls).toBe(3)
    const outcomes = new Set<string>(); for (let seed = 1; seed < 40; seed++) outcomes.add(JSON.stringify(play(seed).ev))
    expect(outcomes.size).toBeGreaterThan(20)
  })
  it('encode / decode round-trips a fight in progress and the decoded fight continues exactly like the original', () => {
    const s = newBattle(21, 'pirateSmall'); fire(s, 'sails'); endPlayerTurn(s)
    const back = decodeBattle(encodeBattle(s))!
    expect(back).toEqual(s)
    expect(endPlayerTurn(back)).toEqual(endPlayerTurn(s)); expect(back).toEqual(s)
    const done = newBattle(2, 'pirateMedium'); applyAction(done, { kind: 'yield' })
    expect(decodeBattle(encodeBattle(done))).toEqual(done)
  })
  it('refuses anything that is not a saved Standoff', () => {
    const good = JSON.parse(encodeBattle(newBattle(1, 'pirateMedium')))
    for (const bad of [null, undefined, '', 'x', '{}', '[]', 'null', JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, kind: 'cargoA' }), JSON.stringify({ ...good, kind: 'nope' }), JSON.stringify({ ...good, turn: 5 }), JSON.stringify({ ...good, ships: [] }), JSON.stringify({ ...good, rolls: -1 }), JSON.stringify({ ...good, rolls: 1.5 }), JSON.stringify({ ...good, ships: [good.ships[0], [99, 10, [2], 2, 2, 0, 3, 3, 8, 8, 4, 0, 0]] }), JSON.stringify({ ...good, over: [9, 9] })])
      expect(decodeBattle(bad as string), String(bad)).toBeUndefined()
  })
})

describe('no stalemate', () => {
  for (const kind of ['pirateMedium', 'pirateSmall'] as const)
    it(`${kind}: 200 seeds of the plan against the plan always end within 30 turns, never as a draw`, () => {
      const how = new Set<string>()
      for (let seed = 1; seed <= 200; seed++) {
        const s = newBattle(seed, kind)
        let n = 0
        while (!s.over && n++ < 200) aiTurn(s)
        expect(s.over, `seed ${seed}`).toBeDefined()
        expect(s.turnNo, `seed ${seed} turns`).toBeLessThanOrEqual(30)
        expect(s.over!.how, `seed ${seed}`).not.toBe('drawn')
        how.add(s.over!.how)
      }
      expect(how.size).toBeGreaterThanOrEqual(1)
    })
  it('the player can always yield and a long fight stops by itself', () => {
    const s = newBattle(1, 'pirateMedium'); s.turnNo = TUNING.battle.maxTurns
    endPlayerTurn(s)
    expect(s.over).toEqual({ winner: null, how: 'drawn' })
  })
})

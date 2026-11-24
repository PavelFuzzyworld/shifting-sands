import { describe, expect, it } from 'vitest'
import { decodeMet, decodeOwed, encodeMet, encodeOwed, oweOwnWay, owedAt, payOwed, scatterHome, settleOwed } from '../src/sim/ownReward.ts'
import { syncFolk } from '../src/sim/folk.ts'
import { decodeRescue, encodeRescue } from '../src/sim/stranded.ts'
import { earn, emptyPurse } from '../src/sim/purse.ts'
import { TUNING } from '../src/sim/tuning.ts'

// Q621 (Pavel 2026-11-23): a rescued person who gets home on their own earns the player the same reward, paid at the next docking at their village.
const sites = [{ id: 0, home: 1 }, { id: 1, home: 2 }, { id: 2, home: 1 }]

describe('Q621: the owed reward', () => {
  it('a rescued person who reaches home without the player is owed once; somebody never rescued owes nothing', () => {
    let owed: readonly number[] = []
    owed = oweOwnWay(owed, 0, true)
    expect(owed).toEqual([0])
    expect(oweOwnWay(owed, 0, true)).toBe(owed) // (never twice)
    expect(oweOwnWay(owed, 1, false)).toBe(owed) // (never rescued: nothing)
  })

  it('it is paid at the person\'s own village only, the same bounty a delivery pays, and then it is gone', () => {
    let owed: readonly number[] = oweOwnWay(oweOwnWay(oweOwnWay([], 0, true), 1, true), 2, true)
    expect(owedAt(sites, owed, 3)).toEqual([]) // (another village: nothing)
    const ids = owedAt(sites, owed, 1)
    expect(ids).toEqual([0, 2])
    const delivery = earn(emptyPurse(), 'bounty', TUNING.money.bounty, 1).kept
    let purse = emptyPurse()
    for (let k = 0; k < ids.length; k++) purse = earn(purse, 'bounty', TUNING.money.bounty, 1).purse
    expect(purse.coins).toBe(delivery * 2) // (the same amount as bringing them home, per person)
    owed = settleOwed(owed, ids)
    expect(owed).toEqual([1])
    expect(owedAt(sites, owed, 1)).toEqual([]) // (the next docking pays nothing more)
  })

  it('it survives a save and a load under its own key (never in the rescue key); junk is dropped; an owed read from an older rescue key still migrates; the told-set round-trips', () => {
    expect(decodeOwed(encodeOwed([1, 2]), 5)).toEqual([1, 2])
    expect(decodeOwed(JSON.stringify([0, 0, 9, 'x', -1, 3]), 5)).toEqual([0, 3])
    expect(decodeOwed(null, 5)).toEqual([])
    expect(JSON.parse(encodeRescue({ aboard: [], home: [0, 1], owed: [1] })).owed).toBeUndefined() // (a 0.7.0 build rewrites that key without it)
    expect(decodeRescue(JSON.stringify({ v: 2, aboard: [], home: [0, 1], owed: [1] }), 5).owed).toEqual([1])
    expect(decodeRescue(JSON.stringify({ v: 2, aboard: [], home: [0], owed: [0, 0, 3, 'x', -1] }), 5).owed).toEqual([0])
    expect(decodeMet(encodeMet([[1, 2], [3, 0]]), 5, 4)).toEqual([[1, 2], [3, 0]])
    expect(decodeMet(JSON.stringify([[1, 9], [9, 1], 'x', [2, 2]]), 5, 4)).toEqual([[2, 2]])
  })
})

describe('Q621: the wiring main.ts runs (pure parts)', () => {
  it('payOwed at a docking pays each owed person of that village once, with a ledger line each, the same coins as a delivery; the next docking pays nothing', () => {
    const purse = emptyPurse()
    const first = payOwed(purse, [0, 1, 2], sites, 1)
    expect(first.ids).toEqual([0, 2])
    expect(first.kept).toBe(TUNING.money.bounty * 2)
    expect(first.purse.coins).toBe(TUNING.money.bounty * 2)
    expect(first.purse.ledger.filter((e) => e.kind === 'bounty' && e.v === 1)).toHaveLength(2)
    expect(first.owed).toEqual([1]) // (village 2's person waits for a docking at village 2)
    const again = payOwed(first.purse, first.owed, sites, 1)
    expect(again.ids).toEqual([]); expect(again.purse).toBe(first.purse) // (no double pay: nothing changed)
    expect(payOwed(first.purse, first.owed, sites, 2).ids).toEqual([1])
  })
  it('a lost fight that leaves people at their own village owes for them (once), whatever the lists held', () => {
    const r = scatterHome([5], [], [0, 5, 2])
    expect(r.home).toEqual([5, 0, 2])
    expect(r.owed).toEqual([0, 2]) // (5 was home already: not owed again)
    expect(scatterHome(r.home, r.owed, [0, 2])).toEqual(r)
  })
  it('a person who gets home in the pool (src/sim/folk.ts) is owed once and paid at the next docking at their village, and a never-rescued person owes nothing', () => {
    const pass = [{ loc: 0 as const, at: 1, dest: 1, tr: 0, to: 0 as const, d: 0, t: 0, rng: 7, model: 'character-a', site: 0 }]
    const sync = syncFolk(pass, [{ id: 0, vi: 1, tv: true }], { homeOf: (id) => sites.find((x) => x.id === id)!.home, modelOf: () => 'character-a', hasHop: () => false })
    expect(sync.home).toEqual([{ id: 0, vi: 1 }])
    const owed = oweOwnWay([], 0, true)
    expect(payOwed(emptyPurse(), owed, sites, 3).ids).toEqual([]) // (a docking elsewhere pays nothing)
    expect(payOwed(emptyPurse(), owed, sites, 1).ids).toEqual([0])
    expect(oweOwnWay([], 1, false)).toEqual([])
  })
})

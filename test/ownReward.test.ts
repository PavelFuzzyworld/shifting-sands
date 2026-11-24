import { describe, expect, it } from 'vitest'
import { oweOwnWay, owedAt, settleOwed } from '../src/sim/ownReward.ts'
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

  it('it survives a save and a load; junk and people not home are dropped; an older save has none', () => {
    const text = encodeRescue({ aboard: [], home: [0, 1], owed: [1] })
    expect(decodeRescue(text, 5).owed).toEqual([1])
    expect(decodeRescue(JSON.stringify({ v: 2, aboard: [], home: [0], owed: [0, 0, 3, 'x', -1] }), 5).owed).toEqual([0])
    expect(decodeRescue(encodeRescue({ aboard: [], home: [0] }), 5).owed).toBeUndefined()
    expect(decodeRescue(JSON.stringify({ v: 2, aboard: [], home: [0] }), 5).owed).toBeUndefined()
  })
})

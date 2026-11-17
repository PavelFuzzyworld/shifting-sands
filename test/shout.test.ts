// Q343: shouting at a village with no dock (src/sim/shout.ts) and the shout form of the village menu (src/sim/villageMenu.ts), and Interact's priority (src/sim/dockFlow.ts interactOffer).
import { describe, expect, it } from 'vitest'
import { shoutFrame, shoutOffer, SHOUT_RANGE } from '../src/sim/shout.ts'
import { layoutSeed, layoutVillage } from '../src/sim/village.ts'
import { makeSpec } from '../src/sim/villageSpec.ts'
import { villageRows, statusLines, type VillageInfo } from '../src/sim/villageMenu.ts'
import { interactOffer } from '../src/sim/dockFlow.ts'
import { TUNING } from '../src/sim/tuning.ts'

const spec = makeSpec('L', 'oct', { along: false, mirror: false, houseRoll: 0.5 })
const bare = layoutVillage(layoutSeed(1, 1), 0, 0, [0, 1], 0, spec)
const built = layoutVillage(layoutSeed(1, 1), 0, 0, [0, 1], 1, spec)

describe('the shout offer', () => {
  it('a found village with no dock, near one of its sites, slow: ok; fast: tooFast; not found, too far, or with a dock: nothing', () => {
    const q = bare.sites[1]!.quay, ship = { x: q.x + bare.sites[1]!.out[0] * 20, z: q.z + bare.sites[1]!.out[1] * 20, vx: 0, vz: 0 }
    expect(shoutOffer([{ vi: 3, found: true, village: bare }], ship)).toMatchObject({ vi: 3, state: 'ok' })
    expect(shoutOffer([{ vi: 3, found: true, village: bare }], { ...ship, vx: TUNING.dock.offerSpeed + 1 })?.state).toBe('tooFast')
    expect(shoutOffer([{ vi: 3, found: false, village: bare }], ship)).toBeUndefined()
    expect(shoutOffer([{ vi: 3, found: true, village: built }], ship)).toBeUndefined()
    expect(shoutOffer([{ vi: 3, found: true, village: bare }], { ...ship, x: 0, z: -(Math.max(...bare.sites.map((k) => Math.hypot(k.quay.x, k.quay.z))) + SHOUT_RANGE + 40) } /* (well beyond every site: the far side of the village) */)).toBeUndefined()
  })
  it('the frame is the ship\'s own pose (slot -1), across pointing from the village to the ship', () => {
    const f = shoutFrame(2, bare, { x: 30, z: 40, heading: 1 })
    expect(f).toMatchObject({ vi: 2, slot: -1, moor: { x: 30, z: 40, heading: 1 } })
    expect(f.across[0]).toBeCloseTo(0.6); expect(f.across[1]).toBeCloseTo(0.8)
  })
  it('Interact: a traveller, a usable dock and bringing one home come first; shout otherwise', () => {
    const sh = { state: 'ok' as const }
    expect(interactOffer(undefined, undefined, undefined, undefined, sh)).toEqual({ kind: 'shout', state: 'ok' })
    expect(interactOffer('ok', undefined, undefined, undefined, sh)?.kind).toBe('board')
    expect(interactOffer(undefined, undefined, { state: 'ok', count: 1 }, undefined, sh)?.kind).toBe('land')
  })
})

describe('the shout menu and the timber row', () => {
  const base: VillageInfo = { name: 'X', slot: -1, slots: 0, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0, landing: false }
  const t = (aboard: number, wanted: number, asked: boolean) => ({ aboard, cap: 2, wanted, asked })
  it('shout: take the job, then hand over timber only with timber aboard; Sail on always', () => {
    const fresh = villageRows({ ...base, shout: true, timber: t(0, 0, false) })
    expect(fresh.map((r) => [r.id, r.enabled])).toEqual([['task', true], ['deliver', false], ['undock', true]])
    expect(villageRows({ ...base, shout: true, timber: t(0, 1, true) }).map((r) => r.enabled)).toEqual([false, false, true])
    expect(villageRows({ ...base, shout: true, timber: t(1, 1, true) }).map((r) => r.enabled)).toEqual([false, true, true])
    expect(statusLines({ ...base, shout: true, timber: t(1, 1, true) }).length).toBeGreaterThan(0)
  })
  it('docked: Load timber only while a village waits and the hold has room', () => {
    const row = (aboard: number, wanted: number) => villageRows({ ...base, slot: 0, slots: 1, timber: t(aboard, wanted, false) }).find((r) => r.id === 'timber')!
    expect(row(0, 0).enabled).toBe(false)
    expect(row(0, 1).enabled).toBe(true)
    expect(row(2, 1).enabled).toBe(false)
  })
  it('docked at a village with unbuilt dock sites (Pavel, 2026-11-16, Saltwick 1 of 3): ask for timber for another dock, then hand it over with timber aboard; none without free sites', () => {
    const rows = (aboard: number, asked: boolean, moreDocks = true) => villageRows({ ...base, slot: 0, slots: 1, moreDocks, timber: t(aboard, 0, asked) }).filter((r) => r.id === 'task' || r.id === 'deliver').map((r) => [r.id, r.enabled])
    expect(rows(0, false)).toEqual([['task', true]])
    expect(rows(0, true)).toEqual([['deliver', false]])
    expect(rows(1, true)).toEqual([['deliver', true]])
    expect(rows(1, true, false)).toEqual([])
  })
})

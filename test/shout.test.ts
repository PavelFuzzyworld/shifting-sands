// Q343: shouting at a village with no dock (src/sim/shout.ts) and the shout form of the village menu (src/sim/villageMenu.ts), and Interact's priority (src/sim/dockFlow.ts interactOffer).
import { describe, expect, it } from 'vitest'
import { shoutFrame, shoutOffer, SHOUT_RANGE } from '../src/sim/shout.ts'
import { layoutSeed, layoutVillage } from '../src/sim/village.ts'
import { makeSpec } from '../src/sim/villageSpec.ts'
import { statusLines, type VillageInfo } from '../src/sim/villageMenu.ts'
import { screenChoices } from '../src/sim/visit.ts'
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

describe('the shout dial and the timber ask (Q471 / Q472)', () => {
  const base: VillageInfo = { name: 'X', slot: -1, slots: 0, people: 5, lost: 0, home: 0, trading: true, aboardHere: 0 }
  const t = (aboard: number, asked: boolean) => ({ aboard, asked })
  it('shout: the top screen is Mayor (up) and Sail on (down); the Mayor asks for timber (greyed "waiting" once asked) and tells the news', () => {
    expect(screenChoices('top', { ...base, shout: true, timber: t(0, false) }).map((c) => [c.id, c.dir, c.enabled])).toEqual([['mayor', 'up', true], ['undock', 'down', true]])
    expect(screenChoices('mayor', { ...base, shout: true, timber: t(0, false) }).map((c) => [c.id, c.dir, c.enabled])).toEqual([['task', 'up', true], ['news', 'left', true], ['back', 'down', true]])
    expect(screenChoices('mayor', { ...base, shout: true, timber: t(0, true) }).find((c) => c.id === 'task')).toMatchObject({ enabled: false, note: 'waiting' })
    expect(statusLines({ ...base, shout: true, timber: t(1, true) }).length).toBeGreaterThan(0)
  })
  it('docked: there is no Load timber choice (Q473: timber comes from felled trees)', () => {
    expect(screenChoices('mayor', { ...base, slot: 0, slots: 1, timber: t(0, false) }).map((r) => String(r.id))).not.toContain('timber')
  })
  it('docked at a village with unbuilt dock sites (Pavel, 2026-11-16, Saltwick 1 of 3): the Mayor offers to ask for timber for another dock (greyed once asked); none without free sites; the news is always there', () => {
    const ask = (asked: boolean, moreDocks = true) => screenChoices('mayor', { ...base, slot: 0, slots: 1, moreDocks, timber: t(0, asked) }).filter((r) => r.id === 'task').map((r) => [r.id, r.enabled])
    expect(ask(false)).toEqual([['task', true]])
    expect(ask(true)).toEqual([['task', false]])
    expect(ask(false, false)).toEqual([])
    expect(screenChoices('mayor', { ...base, slot: 0, slots: 1, timber: t(0, false) }).map((r) => r.id)).toEqual(['news', 'back'])
  })
})

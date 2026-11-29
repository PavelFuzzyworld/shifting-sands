import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearLogs, loadLogs, saveLogs } from '../src/mapStore.ts'
import { clearLogsAt, decodeLogs, dropLog, encodeLogs, fellOutcome, hulkLogSpots, pickupRoom, logsKey, logYaw, nearestLog, pickUpLogs, timberFromFelled, type Log } from '../src/sim/logs.ts'
import { sceneByName } from '../src/sim/testScenes.ts'
import { roomFor } from '../src/sim/hold.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('timber from felled trees (Q473)', () => {
  it('one load per tree while there is room; the rest become logs', () => {
    expect(timberFromFelled(1, 2)).toEqual({ loaded: 1, logs: 0 })
    expect(timberFromFelled(3, 2)).toEqual({ loaded: 2, logs: 1 })
    expect(timberFromFelled(2, 0)).toEqual({ loaded: 0, logs: 2 }) // a full hold, or the dinghy
    expect(timberFromFelled(2, -3)).toEqual({ loaded: 0, logs: 2 })
    expect(timberFromFelled(0, 5)).toEqual({ loaded: 0, logs: 0 })
  })
})

describe('what a tick of felling gives (Q473 review: the main.ts glue as pure helpers)', () => {
  const trees = [{ x: 1, z: 1 }, { x: 2, z: 2 }, { x: 3, z: 3 }]
  it('the dinghy carries nothing: every tree drops a log, in the order they fell from the last', () => {
    expect(fellOutcome(trees, 0, 0)).toEqual({ loaded: 0, drops: [{ x: 3, z: 3 }, { x: 2, z: 2 }, { x: 1, z: 1 }] })
  })
  it('several trees in one tick with room for only some: the first load, the rest drop', () => {
    const o = fellOutcome(trees, 2, 1) // one load of room
    expect(o.loaded).toBe(1); expect(o.drops).toHaveLength(2)
    expect(fellOutcome(trees, 2, 0)).toMatchObject({ loaded: 2 }); expect(fellOutcome(trees, 2, 0).drops).toHaveLength(1)
    expect(fellOutcome(trees, 2, 2)).toMatchObject({ loaded: 0 }) // a full hold
    expect(fellOutcome([], 2, 0)).toEqual({ loaded: 0, drops: [] })
  })
  it('a log is picked up only while sailing and with room', () => {
    expect(pickupRoom(2, 0, true)).toBe(2)
    expect(pickupRoom(2, 1, true)).toBe(1)
    expect(pickupRoom(2, 2, true)).toBe(0) // full
    expect(pickupRoom(0, 0, true)).toBe(0) // the dinghy
    expect(pickupRoom(2, 0, false)).toBe(0) // docked, in a scene's cinematic, a fight, paused
  })
})

describe('lumber logs (Q473)', () => {
  it('Q784: clearLogsAt removes the logs lying at the regrown trees\' keys (a log is dropped at its trunk, to 0.1 m), none else', () => {
    const logs: Log[] = []
    dropLog(logs, 10.04, -3.96); dropLog(logs, 10.04, -3.96); dropLog(logs, 50, 50); dropLog(logs, -0.02, 7)
    expect(clearLogsAt(logs, ['10.0,-4.0', '0.0,7.0', '99.0,99.0'])).toBe(3)
    expect(logs).toEqual([{ x: 50, z: 50 }])
    expect(clearLogsAt(logs, [])).toBe(0)
  })
  it('dropLog rounds to 0.1 m and forgets the oldest beyond the maximum', () => {
    const logs: Log[] = []
    expect(dropLog(logs, 1.04, -2.26)).toEqual({ x: 1, z: -2.3 })
    for (let i = 0; i < TUNING.logs.max + 5; i++) dropLog(logs, i, 0)
    expect(logs).toHaveLength(TUNING.logs.max)
    expect(logs[0]!.x).toBe(5) // the first six drops are gone (the one at 1.0, then 0 to 4)
  })
  it('pickUpLogs takes the nearest within reach, at most `room`, and removes them', () => {
    const logs: Log[] = [{ x: 10, z: 0 }, { x: 2, z: 0 }, { x: 3, z: 0 }, { x: 100, z: 0 }]
    expect(pickUpLogs(logs, 0, 0, 4, 0)).toEqual([])
    expect(pickUpLogs(logs, 0, 0, 4, 1)).toEqual([{ x: 2, z: 0 }])
    expect(logs).toHaveLength(3)
    expect(pickUpLogs(logs, 0, 0, 4, 5)).toEqual([{ x: 3, z: 0 }])
    expect(pickUpLogs(logs, 0, 0, 4, 5)).toEqual([]) // nothing else in reach
    expect(logs).toEqual([{ x: 10, z: 0 }, { x: 100, z: 0 }])
  })
  it('nearestLog and a stable yaw', () => {
    expect(nearestLog([], 0, 0)).toBeUndefined()
    expect(nearestLog([{ x: 5, z: 5 }, { x: 1, z: 1 }], 0, 0)).toEqual({ x: 1, z: 1 })
    const l = { x: 12.3, z: -4.5 }, y = logYaw(l)
    expect(logYaw({ ...l })).toBe(y)
    expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThan(Math.PI * 2)
  })
})

describe('the saved logs (Q473)', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const stub = (): Map<string, string> => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
    return store
  }
  it('the codec round-trips and anything unreadable or of another version gives none', () => {
    const logs: Log[] = [{ x: 1.5, z: -2 }, { x: -300.1, z: 44.4 }]
    expect(encodeLogs(logs).startsWith('v1|')).toBe(true)
    expect(decodeLogs(encodeLogs(logs))).toEqual(logs)
    expect(decodeLogs(encodeLogs([]))).toEqual([])
    for (const bad of [null, undefined, '', 'v2|1.0,2.0', '1.0,2.0', 'v1|1.0,2.0;oops', 'v1|1,2']) expect(decodeLogs(bad)).toEqual([])
  })
  it('more than the maximum in a save keeps the newest', () => {
    const many = Array.from({ length: TUNING.logs.max + 3 }, (_, i): Log => ({ x: i, z: 0 }))
    const back = decodeLogs(encodeLogs(many))
    expect(back).toHaveLength(TUNING.logs.max)
    expect(back[back.length - 1]!.x).toBe(many[many.length - 1]!.x)
  })
  it('mapStore keeps them per seed under their own versioned key and clears them', () => {
    const store = stub()
    expect(loadLogs(3)).toEqual([])
    expect(saveLogs(3, [{ x: 1, z: 2 }])).toBe(true)
    expect(store.has(logsKey(3))).toBe(true)
    expect(logsKey(3)).toContain(':v1:')
    expect(loadLogs(3)).toEqual([{ x: 1, z: 2 }])
    expect(loadLogs(4)).toEqual([])
    expect(clearLogs(3)).toBe(true)
    expect(loadLogs(3)).toEqual([])
  })
  it('blocked storage is harmless', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => { throw new Error('blocked') } })
    expect(loadLogs(1)).toEqual([])
    expect(saveLogs(1, [])).toBe(false)
    expect(clearLogs(1)).toBe(false)
  })
})

describe('the timber scenes (Q473)', () => {
  it('timber-palms, timber-forest and timber-full sail the sailboat; only the last one starts with a full hold', () => {
    for (const name of ['timber-palms', 'timber-forest', 'timber-full']) { const sc = sceneByName(name)!; expect(sc, name).toBeDefined(); expect(sc.vessel).toBe('sailboat'); expect(sc.props).toBe(true) }
    expect(sceneByName('timber-full')!.timber).toBe(roomFor('timber', { travellers: 0, timber: 0 }, 'sailboat')) // (a full sailboat hold: 4 loads, Q474)
    expect(sceneByName('timber-forest')!.timber).toBeUndefined()
    expect(sceneByName('forest')!.vessel).toBeUndefined() // (the older scenes still sail the sand ship)
  })
})

describe('the lumber a full hold leaves beside a hulk (Q525 review)', () => {
  const WRECK_R = 3.6, HULL_GAP = 5.8 // (pirates.ts WRECK_R; the nearest a ship's middle comes to the hulk's middle)
  it('every log is outside the hulk, free, apart from the others, and within a ship\'s pickup reach from some legal ship spot', () => {
    for (const [px, pz] of [[20, 0], [-5, 12], [0, 0]] as const) {
      const spots = hulkLogSpots(100, 50, 100 + px, 50 + pz, 4, WRECK_R)
      expect(spots).toHaveLength(4)
      spots.forEach((s, i) => {
        const d = Math.hypot(s.x - 100, s.z - 50)
        expect(d).toBeGreaterThanOrEqual(WRECK_R + TUNING.logs.reach)
        // a ship's middle on the line hulk -> log, as near the log as the hull allows, is within reach of it
        const m = Math.max(HULL_GAP, d - TUNING.logs.reach + 0.5)
        expect(d - m).toBeLessThanOrEqual(TUNING.logs.reach)
        for (const o of spots.slice(i + 1)) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThanOrEqual(2.5)
      })
    }
  })
  it('it faces the ship, skips blocked ground, and gives fewer when there is no room', () => {
    const toward = hulkLogSpots(0, 0, 50, 0, 1, WRECK_R)[0]!
    expect(toward.x).toBeGreaterThan(0); expect(Math.abs(toward.z)).toBeLessThan(0.01)
    const free = (x: number): boolean => x < 0 // (only the west side is free)
    for (const s of hulkLogSpots(0, 0, 50, 0, 3, WRECK_R, (x) => free(x))) expect(s.x).toBeLessThan(0)
    expect(hulkLogSpots(0, 0, 50, 0, 3, WRECK_R, () => false)).toEqual([])
  })
})

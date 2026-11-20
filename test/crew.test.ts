// Crews (Q274 slice 1): every vessel has a crew list, the spots lie on the hull, the placement follows the vessel's heading / pitch / roll, the animation is a pure function of the key and the
// time and only names clips that exist in the character files.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHARACTER_FILES, HELD_MODELS, CIVILIANS, CREW_CLIPS, PLAYER_CREW, SPEAR, SWORD, crewAnimation, crewOf, crewPlacement, unit } from '../src/sim/crew.ts'
import { HULLS, type HullKind } from '../src/sim/hulls.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { shipPoint } from '../src/sim/shipLanterns.ts'
import { sceneByName, sceneLineup } from '../src/sim/testScenes.ts'

const KINDS = Object.keys(HULLS) as HullKind[]
const glbJson = (name: string): { animations?: { name: string }[]; nodes: { name: string }[] } => {
  const buf = readFileSync(new URL(`../public/assets/models/${name}.glb`, import.meta.url))
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'))
}
const pose = (o: Partial<{ x: number; z: number; heading: number; pitch: number; roll: number; y: number }> = {}) => ({ x: 0, z: 0, heading: 0, pitch: 0, roll: 0, y: 0, ...o })

describe('crew lists', () => {
  it('every hull has a crew list: the ghost and the sailboat none, every other vessel at least one', () => {
    for (const k of KINDS) {
      const crew = crewOf(k, 1, 1)
      if (k === 'ghost' || k === 'sailboat') expect(crew).toEqual([]) // (Q403: the player's sailboat has no hull crew: its crew is the vessel class's)
      else expect(crew.length).toBeGreaterThanOrEqual(1)
    }
  })
  it('the sizes follow the plan: a rower, one driver, 3 for a bulk carrier, 4-6 on a liner', () => {
    expect(crewOf('row', 1, 1).length).toBe(1)
    expect(crewOf('speed', 1, 1).length).toBe(1)
    expect(crewOf('fishing', 1, 1).length).toBe(1)
    expect(crewOf('sail', 1, 1).length).toBe(1)
    expect(crewOf('tow', 1, 1).length).toBe(2)
    expect(crewOf('tug', 1, 1).length).toBeGreaterThanOrEqual(1)
    expect(crewOf('tug', 1, 1).length).toBeLessThanOrEqual(2)
    for (const k of ['cargoA', 'cargoB'] as const) expect(crewOf(k, 1, 1).length).toBeGreaterThanOrEqual(2)
    for (const k of ['liner', 'linerSmall'] as const) { expect(crewOf(k, 1, 1).length).toBeGreaterThanOrEqual(4); expect(crewOf(k, 1, 1).length).toBeLessThanOrEqual(6) }
  })
  it('is deterministic from (hull, id, seed) and varies between vessels', () => {
    for (const k of KINDS) expect(crewOf(k, 7, 3)).toEqual(crewOf(k, 7, 3))
    const models = new Set<string>()
    for (let id = 0; id < 40; id++) for (const m of crewOf('liner', id, 1)) models.add(m.model)
    expect(models.size).toBeGreaterThan(4) // not the same face everywhere
    expect(crewOf('liner', 1, 1).map((m) => m.model)).not.toEqual(crewOf('liner', 2, 1).map((m) => m.model))
    expect(crewOf('liner', 1, 1).map((m) => m.model)).not.toEqual(crewOf('liner', 1, 2).map((m) => m.model))
  })
  it('every model it picks is a shipped character', () => {
    for (let id = 0; id < 30; id++) for (const k of KINDS) for (const m of crewOf(k, id, 1)) expect(CHARACTER_FILES).toContain(m.model)
  })
  it('every spot lies on the hull: inside its footprint (length, width, height), indexes in order', () => {
    for (const k of KINDS) {
      const h = HULLS[k], fp = MODEL_FOOTPRINTS[h.model]!.size
      h.crew.forEach((c, i) => {
        expect(Math.abs(c.bow), `${k}[${i}] bow`).toBeLessThanOrEqual(fp[2] * h.scale / 2)
        expect(Math.abs(c.side), `${k}[${i}] side`).toBeLessThanOrEqual(fp[0] * h.scale / 2)
        expect(c.up, `${k}[${i}] up`).toBeGreaterThanOrEqual(0)
        expect(c.up, `${k}[${i}] up`).toBeLessThanOrEqual(fp[1] * h.scale)
      })
      expect(crewOf(k, 1, 1).map((m) => m.index)).toEqual(h.crew.map((_, i) => i))
    }
  })
  it('the player\'s crew: three, one with the sword, on the ship-medium deck, with fixed characters', () => {
    expect(PLAYER_CREW.length).toBe(3)
    expect(PLAYER_CREW.filter((m) => m.sword).length).toBe(1)
    const fp = MODEL_FOOTPRINTS['ship-medium']!.size
    for (const m of PLAYER_CREW) {
      expect(Math.abs(m.bow)).toBeLessThanOrEqual(fp[2] / 2)
      expect(Math.abs(m.side)).toBeLessThanOrEqual(fp[0] / 2)
      expect(CHARACTER_FILES).toContain(m.model)
      expect(Math.abs(m.side), 'clear of the lanterns on the centre line').toBeGreaterThan(0.3)
    }
    expect(new Set(PLAYER_CREW.map((m) => m.model)).size).toBe(3)
  })
})

describe('crew placement', () => {
  const spot = { bow: 3, side: 1, up: 2, yaw: 0 }
  it('on a level vessel it is the lantern math: shipPoint, heading + PI', () => {
    const p = pose({ x: 10, z: -4, y: 5, heading: 0.6 })
    const c = crewPlacement(p, spot), q = shipPoint(p, 3, 1, 2)
    expect([c.x, c.y, c.z]).toEqual([q.x, q.y, q.z])
    expect(c.rotY).toBeCloseTo(0.6 + Math.PI)
    expect(c.rotX).toBeCloseTo(0)
    expect(c.rotZ).toBeCloseTo(0)
  })
  it('follows the heading: a bow spot is `bow` m ahead along (-sin, -cos) at every heading', () => {
    for (const heading of [0, 1, 2.5, -1.2]) {
      const c = crewPlacement(pose({ heading }), { bow: 4, side: 0, up: 1, yaw: 0 })
      expect(c.x).toBeCloseTo(-Math.sin(heading) * 4, 5)
      expect(c.z).toBeCloseTo(-Math.cos(heading) * 4, 5)
      expect(c.y).toBeCloseTo(1, 5)
    }
  })
  it('follows the pitch (nose up lifts a bow spot, lowers a stern one) and the roll (right side down lowers a starboard spot)', () => {
    const up = crewPlacement(pose({ pitch: 0.2 }), { bow: 4, side: 0, up: 0, yaw: 0 }), down = crewPlacement(pose({ pitch: 0.2 }), { bow: -4, side: 0, up: 0, yaw: 0 })
    expect(up.y).toBeGreaterThan(0.5)
    expect(down.y).toBeLessThan(-0.5)
    const starboard = crewPlacement(pose({ roll: 0.2 }), { bow: 0, side: 3, up: 0, yaw: 0 })
    expect(starboard.y).toBeLessThan(-0.4)
    expect(crewPlacement(pose({ pitch: 0.2 }), { bow: 0, side: 0, up: 0, yaw: 0 }).rotX).toBeCloseTo(-0.2)
    expect(crewPlacement(pose({ roll: 0.2 }), { bow: 0, side: 0, up: 0, yaw: 0 }).rotZ).toBeCloseTo(0.2)
  })
  it('a member turned a quarter turn keeps the ship\'s tilt but about its own axes', () => {
    const c = crewPlacement(pose({ pitch: 0.2, heading: 1 }), { bow: 0, side: 0, up: 0, yaw: Math.PI / 2 })
    expect(c.rotY).toBeCloseTo(1 + Math.PI + Math.PI / 2)
    expect(c.rotX).toBeCloseTo(0, 5) // the ship's pitch is now a roll for the member
    expect(c.rotZ).toBeCloseTo(-0.2, 5)
  })
})

describe('crew animation', () => {
  const members = [...KINDS.flatMap((k) => crewOf(k, 5, 1)), ...PLAYER_CREW]
  it('is a pure function of (member, id, time)', () => {
    for (const m of members) for (const t of [0, 1.7, 33.3, 1000]) expect(crewAnimation(m, 5, t)).toEqual(crewAnimation(m, 5, t))
  })
  it('only names clips from CREW_CLIPS, and those exist in every character glb (static, idle, sit, drive, interact-right, pick-up, emote-yes, holding-right, attack-melee-right)', () => {
    for (const m of members) for (let t = 0; t < 40; t += 0.37) expect(CREW_CLIPS).toContain(crewAnimation(m, 5, t).name)
    expect(CREW_CLIPS).toContain(crewAnimation(PLAYER_CREW[2]!, 'player', 0, true).name)
    for (const f of CHARACTER_FILES.filter((n) => n !== SWORD && n !== SPEAR && !HELD_MODELS.includes(n))) {
      const names = glbJson(f).animations!.map((a) => a.name)
      for (const clip of CREW_CLIPS) expect(names, `${f} has ${clip}`).toContain(clip)
      expect(glbJson(f).nodes.map((n) => n.name)).toContain('arm-right') // where the sword hangs
    }
  })
  it('seated poses hold; the workers alternate idle with interact-right / pick-up on a timer that differs per member', () => {
    expect(crewAnimation({ ...PLAYER_CREW[0]!, pose: 'sit' }, 1, 12.3).name).toBe('sit')
    expect(crewAnimation({ ...PLAYER_CREW[0]!, pose: 'drive' }, 1, 12.3).name).toBe('drive')
    const worker = { ...PLAYER_CREW[1]!, pose: 'work' as const }
    const seen = new Set<string>()
    for (let t = 0; t < 12; t += 0.1) seen.add(crewAnimation(worker, 'x', t).name)
    expect([...seen].sort()).toEqual(['idle', 'interact-right', 'pick-up'])
    const a = Array.from({ length: 110 }, (_, i) => crewAnimation(worker, 'a', i * 0.1).name).join()
    const b = Array.from({ length: 110 }, (_, i) => crewAnimation(worker, 'b', i * 0.1).name).join()
    expect(a).not.toBe(b)
    for (let t = 0; t < 30; t += 0.25) expect(crewAnimation(worker, 'x', t).name).not.toBe('walk') // never walks on the spot
  })
  it('the sword-bearer holds the sword out and swings once (no loop) when hit', () => {
    const knight = PLAYER_CREW.find((m) => m.sword)!
    expect(crewAnimation(knight, 'player', 3)).toEqual({ name: 'holding-right', loop: true })
    expect(crewAnimation(knight, 'player', 3, true)).toEqual({ name: 'attack-melee-right', loop: false })
    expect(crewAnimation(PLAYER_CREW[0]!, 'player', 3, true).name).not.toBe('attack-melee-right') // only the sword-bearer
  })
  it('unit() is in [0, 1) and stable', () => {
    for (let i = 0; i < 50; i++) { const u = unit(`k${i}`); expect(u).toBeGreaterThanOrEqual(0); expect(u).toBeLessThan(1); expect(u).toBe(unit(`k${i}`)) }
    expect(CIVILIANS.length).toBe(10)
  })
})

describe('crew-harbor scene', () => {
  it('lines up one vessel of every kind with a crew, ahead of the dock and not on top of each other', () => {
    const sc = sceneByName('crew-harbor')!, line = sceneLineup(sc)
    for (const k of ['row', 'speed', 'fishing', 'sail', 'canoe', 'tug', 'tow', 'cargoA', 'cargoB', 'liner', 'linerSmall'] as const) expect(line.map((l) => l.hull)).toContain(k)
    for (let i = 0; i < line.length; i++) for (let j = i + 1; j < line.length; j++) expect(Math.hypot(line[i]!.x - line[j]!.x, line[i]!.z - line[j]!.z)).toBeGreaterThan(8)
    expect(sceneLineup(sceneByName('skiffs')!)).toEqual([])
  })
})

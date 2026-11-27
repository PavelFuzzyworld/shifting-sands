// The race gates (Pavel 2026-11-26, gates redesign): the pieces src/sim/raceGateSet.ts says stand now (only for the race in progress), as plain objects on the live sand: made when listed, removed when not. A gate stands upright, `sink` m into the sand, facing the way a ship passes (the model's +Z turned by `yaw`);
// the standing arrow (Kenney arrow-standing) 25 m before a start gate stands on the sand and points the same way.
import type { EngineObject3D as EngineObject3DType } from 'littlejsengine'
import { EngineObject3D, vec3 } from 'littlejsengine'
import { ARROW_MODEL, markPerp, type RaceCourse } from '../sim/raceCourses.ts'
import { racePieces, type RaceGateRace } from '../sim/raceGateSet.ts'
import { TUNING } from '../sim/tuning.ts'
import type { Catalog } from './modelCatalog.ts'
import { onNightLevel } from './traffic.ts'

/** Q239 slice 2: how much a gate lights itself at full night (the lantern level 0..1 scales it): the whole gate glows softly, like the houseboat windows and the trains' lamps, without a light of its own (the light slots are full). */
export const GATE_GLOW = 0.6
/** The self-light of a gate at lantern level `l`. */
export const gateGlow = (l: number): number => GATE_GLOW * Math.max(0, Math.min(1, l))

export interface RaceGates {
  /** Stands the pieces of the race in progress on `course` (none: nothing stands); `groundAt` is the live sand height; `preview` = the course fly-over plays (every gate stands). */
  update(course: RaceCourse | undefined, race: RaceGateRace | undefined, groundAt: (x: number, z: number) => number, preview?: boolean): void
  /** How many pieces stand (tests and screenshots). */
  count(): number
  destroy(): void
}

export function buildRaceGates(catalog: Catalog): RaceGates {
  const G = TUNING.races.gate, objs = new Map<string, EngineObject3DType>()
  let level = 0
  const off = onNightLevel((l) => { level = l; for (const o of objs.values()) o.emissive = gateGlow(l) }) // (the same lantern level the fleet's windows glow at, src/render/traffic.ts)
  return {
    update(course, race, groundAt, preview = false) {
      const list = racePieces(course, race, preview), have = new Set(list.map((p) => p.key))
      for (const [k, o] of objs) if (!have.has(k)) { o.destroy(); objs.delete(k) }
      for (const p of list) {
        let o = objs.get(p.key)
        if (!o) {
          const e = catalog.get(p.model)
          o = new EngineObject3D(vec3(p.x, 0, p.z), e.mesh, e.texture); o.castShadow = true; o.receiveShadow = true; o.emissive = gateGlow(level)
          objs.set(p.key, o)
        }
        const isArrow = p.model === ARROW_MODEL, [px, pz] = markPerp(p.yaw), w = isArrow ? 0 : 2.7 * p.scale
        const y = Math.min(groundAt(p.x, p.z), groundAt(p.x + px * w, p.z + pz * w), groundAt(p.x - px * w, p.z - pz * w)) - (isArrow ? 0.05 : G.sink)
        o.pos3D = vec3(p.x, y, p.z)
        o.rotation3D = vec3(0, p.yaw, 0)
        o.scale3D = vec3(p.scale, p.scale, p.scale)
      }
    },
    count: () => objs.size,
    destroy() { off(); for (const o of objs.values()) o.destroy(); objs.clear() },
  }
}

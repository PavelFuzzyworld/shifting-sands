// The pirates' wrecks (Q376 slice 2): a sunk pirate ship lies where it went down as the Pirate Kit's wreck model (ship-wreck.glb), listing a little, on the ground. One object per wreck, made and removed as the
// list of wrecks changes. The sim is src/sim/pirates.ts (state 'beaten'); it is solid (WRECK_R) and salvageable once.
import type { EngineObject3D as EngineObject3DType } from 'littlejsengine'
import { EngineObject3D, vec3 } from 'littlejsengine'
import type { Catalog } from './modelCatalog.ts'

export interface WreckView {
  /** The wrecks to show now (id, place, heading): objects are made for new ones and removed for those gone. `lieOf` gives a wreck's model base and whether the sand hides it (Q681: src/sim/pirates.ts wreckLie). */
  update<W extends { id: number; x: number; z: number; heading: number }>(wrecks: readonly W[], lieOf: (w: W) => { base: number; hidden: boolean }): void
  destroy(): void
}

export function buildWreckView(catalog: Catalog): WreckView {
  const entry = catalog.get('ship-wreck'), objs = new Map<number, EngineObject3DType>()
  return {
    update(wrecks, lieOf) {
      const live = new Set(wrecks.map((w) => w.id))
      for (const [id, o] of objs) if (!live.has(id)) { o.destroy(); objs.delete(id) }
      for (const w of wrecks) {
        let o = objs.get(w.id)
        if (!o) { o = new EngineObject3D(vec3(w.x, 0, w.z), entry.mesh, entry.texture); o.castShadow = true; o.receiveShadow = true; objs.set(w.id, o) }
        const lie = lieOf(w)
        o.pos3D = vec3(w.x, lie.hidden ? -5000 : lie.base, w.z)
        o.rotation3D = vec3(0.05, w.heading + Math.PI, 0.22) // (listing to one side, bow slightly up)
      }
    },
    destroy() { for (const o of objs.values()) o.destroy(); objs.clear() },
  }
}

// The far beacon's line of sight against the REAL world hash and streamed prop tiles (Q316 review H2, M1): an outcrop lighthouse's own tower collider (a circle on the lamp, with a top) used to hide its own
// beacon whenever its tile was streamed; the villages' colliders have no `top` and counted as infinitely tall; the whole hash was looped for every test.
import { afterEach, describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { buildHash, chained } from '../src/sim/collision.ts'
import { makeTrainCtx, solidsNear } from '../src/sim/trainWorld.ts'
import { getLighthouses, lampHidden, lampPos, type Lighthouse } from '../src/sim/lighthouses.ts'

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8]
afterEach(() => setPads([]))

describe('the beacon line of sight with the real colliders', () => {
  it('an outcrop lighthouse seen from 200 m is not hidden by its own tower, streamed or not', () => {
    let tested = 0, without = 0, withHash = 0
    for (const seed of SEEDS) {
      const l = getLighthouses(seed).find((x) => x.source === 'outcrop')
      if (!l) continue
      const w = getWorld(seed); setPads(w.pads)
      const ctx = makeTrainCtx(w); solidsNear(ctx, l.x, l.z, 300) // (streams the tiles round the lamp)
      const hash = chained(w.hash, ctx.tileHash)!, lamp = lampPos(l)
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, cx = l.x + Math.cos(a) * 200, cz = l.z + Math.sin(a) * 200
        if (!lampHidden(seed, cx, lamp.y + 5, cz, l)) { without++; if (!lampHidden(seed, cx, lamp.y + 5, cz, l, hash)) withHash++ }
      }
      tested++
      setPads([])
    }
    expect(tested).toBeGreaterThan(0)
    expect(without).toBeGreaterThan(0)
    expect(withHash, 'other rocks may hide the lamp from some sides, never most of them').toBeGreaterThanOrEqual(Math.ceil(without * 0.6))
  })
  it('the lighthouse\'s own tower collider alone never hides its lamp, however low the camera', () => {
    let tested = 0
    for (const seed of SEEDS) {
      const l = getLighthouses(seed).find((x) => x.source === 'outcrop')
      if (!l) continue
      const w = getWorld(seed); setPads(w.pads)
      const ctx = makeTrainCtx(w); solidsNear(ctx, l.x, l.z, 100)
      const tower = ctx.tileHash.all.filter((c) => Math.hypot(c.x - l.x, c.z - l.z) < 3 && c.top !== undefined)
      expect(tower.length, `seed ${seed} has a tower collider`).toBeGreaterThan(0)
      const alone = buildHash(tower)
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, cx = l.x + Math.cos(a) * 120, cz = l.z + Math.sin(a) * 120
        if (!lampHidden(seed, cx, l.baseY + 1, cz, l)) expect(lampHidden(seed, cx, l.baseY + 1, cz, l, alone), `seed ${seed} side ${k}`).toBe(false)
      }
      tested++
      setPads([])
    }
    expect(tested).toBeGreaterThan(0)
  })
  it('a village between the camera and the lamp does not hide it when the line is high above; a village wall low on the line does', () => {
    const seed = 1, w = getWorld(seed); setPads(w.pads)
    const v = w.villages[0]!.village, tower = v.colliders.find((c) => c.kind === 'tower')!
    const lamp: Lighthouse = { id: 97, x: tower.x + 400, z: tower.z, baseY: 40, yaw: 0, source: 'spire', ref: -1, phase: 0, lit: true, broken: false, repaired: false, room: 10 }
    const lp = lampPos(lamp), cx = tower.x - 400
    expect(lampHidden(seed, cx, lp.y + 200, tower.z, lamp, w.hash), 'the line passes far above the village').toBe(false)
    // a level line 9 m over the ground through a village tower (14 m) is below its top: the village hides the lamp
    const gy = heightAt(seed, tower.x, tower.z), c = lampPos({ ...lamp, baseY: 0 }).y
    const low: Lighthouse = { ...lamp, x: tower.x + 40, baseY: gy + 9 - c }
    expect(lampHidden(seed, tower.x - 60, gy + 9, tower.z, low), 'the ground alone does not hide it').toBe(false)
    expect(lampHidden(seed, tower.x - 60, gy + 9, tower.z, low, w.hash)).toBe(true)
    setPads([])
  })
})

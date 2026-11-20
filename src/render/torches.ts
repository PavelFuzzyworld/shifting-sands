// Real flames on the lanterns (Q230): LittleJS's built-in 'torch' particle effect (particleEffect3D) on the nearest TUNING.torch.max lit lanterns, from every light source
// (village lanterns, the player's ship lanterns, NPC vessel lamps). The glow billboards stay (far lanterns, and the soft halo). The sources call submitTorches each frame
// from their update; flushTorches (called from drawLanterns) picks the nearest (src/sim/torches.ts) and moves a pooled emitter onto each pick. An emitter whose lantern is
// not picked is parked: emitRate 0, so its last particles die out. Emitters are made lazily and never destroyed except by resetTorches (currently unused: a scene change keeps the
// pool, and the flames park themselves once the sources stop submitting). A changed TUNING.torch.scale is applied to every pooled emitter when it changes. A frame in which NO source
// submitted (a resize frame, a hitch) keeps the last selection; the flames are parked only after EMPTY_FRAMES such frames in a row.
import { ParticleEmitter3D, particleEffect3D, render3D, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { selectTorches, type TorchCandidate } from '../sim/torches.ts'

/** Q484: every fire in the game is a real flame: the villages' (towers, gates, quays, guards' spears), the player's ship and boats, the NPC vessels' lamps, the lighthouses' big fires and the trains' headlamps. The pool (TUNING.torch.max, the quality caps) is shared: more sources never cost more emitters, only the nearest burn. */
export type TorchSource = 'village' | 'ship' | 'vessel' | 'lighthouse' | 'train'
const SOURCES: readonly TorchSource[] = ['village', 'ship', 'vessel', 'lighthouse', 'train']
const STRIDE = 100000 // candidate id = source index * STRIDE + index in the source's list

interface Submission { pts: readonly { x: number; y: number; z: number }[]; level: number; dy: number }
const subs = new Map<TorchSource, Submission>()
const pool: ParticleEmitter3D[] = []
const owner = new Map<number, ParticleEmitter3D>() // candidate id -> the emitter on it
let active = 0
let emptyFrames = 0
let lastScale = NaN
const EMPTY_FRAMES = 6

/** Offer a source's lantern points for this frame (level 0..1; dy lifts the flame above each point). Replaces the source's previous offer. */
export function submitTorches(source: TorchSource, pts: readonly { x: number; y: number; z: number }[], level: number, dy: number): void {
  subs.set(source, { pts, level, dy })
}

/** Pick the nearest lit lanterns and move the emitters onto them (call once a frame, after the sources' updates). */
export function flushTorches(): void {
  const T = TUNING.torch
  const maxTorches = Math.min(T.max, CAPS.torchMax), rate = Math.min(T.rate, CAPS.torchRate) // the quality ladder (Q294) can lower both
  if (subs.size === 0 && ++emptyFrames < EMPTY_FRAMES) return // nothing submitted this tick: keep the flames as they are
  if (subs.size > 0) emptyFrames = 0
  if (T.scale !== lastScale) { lastScale = T.scale; for (const e of pool) e.scale3D = vec3(T.scale) }
  const cands: TorchCandidate[] = []
  SOURCES.forEach((s, si) => {
    const sub = subs.get(s)
    if (!sub || sub.level <= 0.001) return
    sub.pts.forEach((p, i) => cands.push({ id: si * STRIDE + i, x: p.x, y: p.y + sub.dy, z: p.z, level: sub.level }))
  })
  const cam = render3D.camera.pos
  const picks = selectTorches(maxTorches > 0 ? cands : [], cam.x, cam.y, cam.z, maxTorches, T.range)
  const keep = new Set(picks.map((p) => p.id))
  for (const [id, e] of owner) if (!keep.has(id)) { e.emitRate = 0; owner.delete(id) } // park
  const used = new Set(owner.values())
  const free = pool.filter((e) => !used.has(e))
  active = 0
  for (const p of picks) {
    let e = owner.get(p.id)
    if (!e) {
      e = free.pop()
      if (!e) {
        e = particleEffect3D('torch', vec3(p.x, p.y, p.z), { scale: T.scale, emitRate: 0 })
        if (!e) continue
        pool.push(e)
      }
      owner.set(p.id, e)
    }
    e.pos3D = vec3(p.x, p.y, p.z)
    e.emitRate = rate * p.level
    active++
  }
  subs.clear() // a source that stops submitting (scene gone, day) loses its flames next frame
}

/** For tests / debugging: how many lanterns have a flame burning. */
export const torchesOn = (): number => active
/** Drops every emitter (a full reset). */
export function resetTorches(): void { for (const e of pool) e.destroy(); pool.length = 0; owner.clear(); subs.clear(); active = 0; emptyFrames = 0 }

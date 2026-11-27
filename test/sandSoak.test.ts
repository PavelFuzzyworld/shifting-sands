// Q681 slice 5 (the shifting dunes' soak): the dunes drift at the real rate (the sand time = world time) while
// 1) the trade traffic sails over them: no ship ends inside a solid rock (one the sand does not cover and the hull did not meet buried), every ship keeps moving (SOAK: turns at least one leg, skips ahead when stuck at most twice);
// 2) ships parked over the drifting sand rocks (put there while the sand covered the rock) are never shoved as the rocks come out under them, and never creep;
// 3) every find on drifting ground (chests and wrecks) is buried by a crest and uncovered again (within 6 days: a crest can take more than a day to pass where the dunes' warp spreads them).
// SOAK (CI only): 3 in-game days (84 m of drift, one and a half crest spacings) on seeds 1-3. Quick: 4 minutes on seed 1. The finds (analytic, cheap): 6 days on seeds 1-3 (SOAK: 1-10).
import { describe, expect, it } from 'vitest'
import { addColliders, buildHash, buried, hullCentres, hullOf, isOverBuried, type Collider } from '../src/sim/collision.ts'
import { consumeRelocation } from '../src/sim/relocations.ts'
import { findLie, scatterFinds } from '../src/sim/finds.ts'
import { layoutTile } from '../src/sim/props.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { heightAt, heightAtTime, heightParts, sandTime, setPads, setSandTime } from '../src/sim/terrain.ts'
import { hullColliders, spawnTraffic, stepTraffic } from '../src/sim/traffic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { ciTime, tier } from './soak.ts'

const DAYS3 = 3 * TUNING.day.length
const FRAME = 1 / 60
const drifts = (seed: number, x: number, z: number): boolean => heightParts(seed, x, z).gainMove * TUNING.terrain.duneHeight > 2

/** Every prop tile's rock colliders with a `top` (the mound circles a crest can bury) on drifting ground, and all the tiles' colliders as a hash with the world's own. */
function propWorld(seed: number): { hash: ReturnType<typeof buildHash>; mounds: Collider[] } {
  const w = getWorld(seed), centres = w.villages.map((v) => v.village), T = TUNING.props.tile, half = TUNING.world.size / 2
  const all: Collider[] = [], mounds: Collider[] = []
  for (let tx = Math.floor(-half / T); tx * T < half; tx++) for (let tz = Math.floor(-half / T); tz * T < half; tz++) {
    for (const c of layoutTile(seed, tx, tz, centres).colliders) { all.push(c); if (c.kind === 'rock' && c.top !== undefined && drifts(seed, c.x, c.z)) mounds.push(c) }
  }
  const hash = buildHash(w.colliders)
  addColliders(hash, all)
  return { hash, mounds }
}

describe('Q681 soak: the dunes drift at the real rate', () => {
  it('the traffic sails over the drifting dunes: never inside a solid rock, every ship keeps moving (SOAK: 3 days, seeds 1-3; quick: 4 min, seed 1)', () => {
    const was = sandTime()
    try {
      for (const seed of tier([1], [1, 2, 3])) {
        const w = getWorld(seed)
        setPads(w.pads) // (first: the props' rest heights and the drift read the village pads)
        const { hash } = propWorld(seed), tr = spawnTraffic(seed, w.routes)
        const moved = tr.ships.map(() => 0), last = tr.ships.map((t) => ({ x: t.x, z: t.z })), legs = tr.ships.map(() => 0), leg0 = tr.ships.map((t) => t.leg), jumps = tr.ships.map(() => 0)
        for (const t of tr.ships) consumeRelocation(t) // (the spawn's own placement)
        let worst = 0, where = ''
        const n = Math.round(tier(240, DAYS3) / FRAME)
        for (let i = 0; i < n; i++) {
          setSandTime(i * FRAME)
          stepTraffic(tr, { seed, routes: w.routes, hash }, FRAME)
          tr.ships.forEach((t, k) => { if (consumeRelocation(t)) jumps[k]!++; if (t.leg !== leg0[k]) { legs[k]!++; leg0[k] = t.leg } }) // (a stuck ship skips ahead: a relocation; a leg turned = real progress)
          if (i % 30 !== 0) continue // (twice a second)
          tr.ships.forEach((t, k) => {
            moved[k]! += Math.hypot(t.x - last[k]!.x, t.z - last[k]!.z); last[k] = { x: t.x, z: t.z }
            for (const c of hullColliders(t, t.hull, false)) {
              for (const o of hash.all) {
                if (o.kind !== 'rock' || Math.abs(o.x - c.x) > o.r + c.r || Math.abs(o.z - c.z) > o.r + c.r) continue
                const deep = o.r + c.r - Math.hypot(o.x - c.x, o.z - c.z)
                if (deep <= 0 || buried(o, (x, z) => heightAt(seed, x, z), o.x, o.z) || isOverBuried(t, o)) continue
                if (deep > worst) { worst = deep; where = `seed ${seed} ship ${k} t ${(i * FRAME).toFixed(0)} s at ${o.x.toFixed(0)},${o.z.toFixed(0)}` }
              }
            }
          })
        }
        expect(worst, `deepest into a solid rock: ${where}`).toBeLessThan(1.5) // (the steering keeps clear; a graze of the push-out's tolerance is allowed)
        tr.ships.forEach((t, k) => {
          const who = `seed ${seed} ship ${k} (${t.hull}, ${t.behaviour})`
          expect(moved[k], who).toBeGreaterThan(100)
          expect(jumps[k], `${who}: skipped ahead when stuck`).toBeLessThanOrEqual(tier(0, 2)) // (a stuck ship skips ahead out of the player's sight: none in the quick run; one that keeps doing it is caught in the dunes)
          if (tier(false, true)) expect(legs[k], `${who}: turned no leg in 3 days`).toBeGreaterThanOrEqual(1) // (real progress, not shuffling: the longest leg takes a slow tow under 5 minutes)
        })
      }
    } finally { setSandTime(was); setPads([]) }
  }, ciTime(tier(120_000, 600_000)))

  it('ships parked over drifting sand rocks (put there while the sand covers them) are never shoved as the rocks come out, and never creep (SOAK: 3 days, up to 4 rocks a seed on the first 3 seeds that have such rocks; quick: 4 min, the first such seed)', () => {
    const was = sandTime()
    try {
      let tested = 0, emerged = 0, seeds = 0
      for (let seed = 1; seed <= 8 && seeds < tier(1, 3); seed++) { // (the first 1 (SOAK: 3) seeds with drifting mound circles to park over: since the race courses (Q239) clear their corridors, seed 2 has none)
        const w = getWorld(seed)
        setPads(w.pads) // (first: the props' rest heights and the drift read the village pads)
        const { hash, mounds } = propWorld(seed)
        const picks: { c: Collider; t0: number; h: number }[] = [], H = hullOf({}), M = TUNING.collision.buriedMargin
        for (const c of mounds) { // (a hull at rest over a mound circle: touching no always-solid circle (a rock's own), and every circle it touches under the sand at the first such sand time: it came to rest there then)
          if (picks.length >= 4 || picks.some((p) => Math.hypot(p.c.x - c.x, p.c.z - c.z) < 60)) continue
          found: for (let h = 0; h < 6.28; h += 0.785) {
            const hull = hullCentres({ ...newShip(c.x, c.z, h) })
            const touch = hash.all.filter((o) => o.kind !== 'ship' && hull.some(([x, z]) => Math.hypot(x - o.x, z - o.z) < H.radius + o.r + 0.3))
            if (touch.some((o) => o.top === undefined) || !touch.length) continue
            for (let t = 0; t < DAYS3; t += 5) if (touch.every((o) => hull.every(([x, z]) => Math.hypot(x - o.x, z - o.z) >= H.radius + o.r || heightAtTime(seed, x, z, t) > o.top! + M + 0.3))) { picks.push({ c, t0: t, h }); break found }
          }
        }
        if (!picks.length) continue
        seeds++
        for (const { c, t0, h } of picks) {
          const s = newShip(c.x, c.z, h), n = Math.round(tier(240, DAYS3) / FRAME)
          let step = 0
          for (let i = 0; i < n; i++) {
            setSandTime(t0 + i * FRAME)
            const px = s.x, pz = s.z
            stepShip(s, { steer: 0, gearDelta: 0, brake: 0, throttle: 0 }, { dx: 0, dz: 0, speed: 0 }, seed, FRAME, hash)
            step = Math.max(step, Math.hypot(s.x - px, s.z - pz))
            if (i % 30 === 0 && s.overBuried) for (const o of s.overBuried.values()) if (hullCentres(s).some(([x, z]) => Math.hypot(x - o.x, z - o.z) < H.radius + o.r && !buried(o, (gx, gz) => heightAt(seed, gx, gz), x, z))) emerged++ // (a remembered rock the sand has uncovered under an overlapping hull circle, where resolveShip decides: the no-shove memory at work)
          }
          expect(step, `seed ${seed} rock at ${c.x.toFixed(0)},${c.z.toFixed(0)}: the largest move in one tick`).toBeLessThan(0.05)
          expect(Math.hypot(s.x - c.x, s.z - c.z), `seed ${seed} rock at ${c.x.toFixed(0)},${c.z.toFixed(0)}: crept`).toBeLessThanOrEqual(0.5)
          tested++
        }
      }
      expect(seeds, 'seeds with drifting mound circles to park over').toBe(tier(1, 3))
      expect(tested).toBeGreaterThan(0)
      if (tier(false, true)) expect(emerged, 'some rock came out of the sand under a parked hull').toBeGreaterThan(0) // (3 days pass a trough everywhere; 4 minutes may not)
    } finally { setSandTime(was); setPads([]) }
  }, ciTime(tier(120_000, 600_000)))

  it('every chest and wreck on drifting ground is buried by a crest and uncovered again within 6 days (seeds 1-3; SOAK: 1-10)', () => {
    let checked = 0
    for (let seed = 1; seed <= tier(3, 10); seed++) {
      setPads(getWorld(seed).pads)
      try {
        for (const f of scatterFinds(seed)) {
          if (f.kind === 'crate' || !drifts(seed, f.x, f.z)) continue
          let buriedAt = -1, againAt = -1
          for (let t = 0; t <= 2 * DAYS3; t += 5) { // (6 days: where the dunes' warp spreads the crests, one takes more than a day to pass)
            const l = findLie(seed, f, t)
            if (!l.exposed && buriedAt < 0) buriedAt = t
            if (buriedAt >= 0 && l.exposed) { againAt = t; break }
          }
          expect(buriedAt, `seed ${seed} find ${f.id}: buried`).toBeGreaterThan(0)
          expect(againAt, `seed ${seed} find ${f.id}: uncovered again`).toBeGreaterThan(buriedAt)
          checked++
        }
      } finally { setPads([]) }
    }
    expect(checked).toBeGreaterThan(0)
  })
})

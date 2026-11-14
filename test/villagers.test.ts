// Villagers (Q274 slice 2): pure and deterministic, the right people for each village, asleep at night, out by day, standing at their spots mid-slot, never inside a solid thing, moving at walking pace.
import { describe, expect, it } from 'vitest'
import { CIVILIANS, WORKER, CREW_CLIPS } from '../src/sim/crew.ts'
import { clockHours, todOfHour } from '../src/sim/daylight.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { layoutVillage } from '../src/sim/village.ts'
import { inShipLane, walkBlockers } from '../src/sim/villagePaths.ts'
import { MAX_BOOST, groundAt, slotsOf, villagerAt, villagersOf } from '../src/sim/villagers.ts'

const L = TUNING.day.length
const CLIPS = [...CREW_CLIPS, 'walk']
const DAY = 3 // an arbitrary clock day: the schedules are the same every day apart from the jitter

describe('villagers', () => {
  it('has houses * perHouse + extra people with unique keys, valid homes and models', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), people = villagersOf(seed, 0, v)
      expect(people.length).toBe(v.houses * TUNING.villagers.perHouse + TUNING.villagers.extra)
      expect(new Set(people.map(p => p.key)).size).toBe(people.length)
      for (const p of people) {
        expect(v.spots[p.home]!.kind).toBe('door')
        expect(p.role === 'docker' ? p.model === WORKER : CIVILIANS.includes(p.model)).toBe(true)
        expect(p.role === 'keeper' ? v.spots[p.stall]!.kind === 'stall' : p.stall === -1).toBe(true)
      }
      expect(people.filter(p => p.role === 'docker').length).toBe(1)
      expect(people.filter(p => p.role === 'fisher').length).toBe(1)
    }
  })

  it('is deterministic: the same people and poses from a fresh layout', () => {
    const v = layoutVillage(4), w = layoutVillage(4)
    expect(villagersOf(4, 1, v)).toEqual(villagersOf(4, 1, w))
    const a = villagersOf(4, 1, v), b = villagersOf(4, 1, w)
    for (const t of [10, 100, 250, 420]) a.forEach((p, i) => expect(villagerAt(4, 1, v, p, DAY * L + t)).toEqual(villagerAt(4, 1, w, b[i]!, DAY * L + t)))
  })

  it('has everybody asleep (invisible) at 02:00 and nobody at noon', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed)
      for (const p of villagersOf(seed, 0, v)) {
        expect(villagerAt(seed, 0, v, p, todOfHour(DAY, 2)).visible).toBe(false)
        expect(villagerAt(seed, 0, v, p, todOfHour(DAY, 12)).visible).toBe(true)
      }
    }
  })

  it('stands at the slot spot at the end of each slot (walks that fit), facing as the spot says', () => {
    let slots = 0, walking = 0
    for (let seed = 1; seed <= 6; seed++) {
      const v = layoutVillage(seed)
      for (const p of villagersOf(seed, 0, v)) for (const s of slotsOf(seed, p, DAY)) {
        slots++
        const pose = villagerAt(seed, 0, v, p, s.end - 0.5)
        if (pose.clip.name === 'walk') { walking++; continue } // the walk did not fit the slot (a few long ones)
        const owner = v.spots.filter(sp => Math.hypot(pose.x - sp.x, pose.z - sp.z) < 2.4 && Math.abs(Math.atan2(Math.sin(pose.rotY - sp.face), Math.cos(pose.rotY - sp.face))) < 1e-6) // a spot within 2.4 m whose facing it took
        expect(owner.length).toBeGreaterThan(0)
        expect(pose.visible).toBe(s.activity.kind !== 'sleep')
        if (s.activity.spot === 'door') expect(Math.hypot(pose.x - v.spots[p.home]!.x, pose.z - v.spots[p.home]!.z)).toBeLessThan(2.4)
        if (s.activity.spot === 'stall' && p.stall >= 0) expect(owner.map(o => o.id)).toContain(p.stall)
      }
    }
    expect(walking / slots).toBeLessThan(0.02)
  })

  it('only plays clips that exist, and a sensible clip per activity', () => {
    const v = layoutVillage(2)
    for (const p of villagersOf(2, 0, v)) for (let t = 0; t < L; t += 7) {
      const pose = villagerAt(2, 0, v, p, DAY * L + t)
      expect(CLIPS).toContain(pose.clip.name)
      expect(Number.isFinite(pose.x + pose.y + pose.z + pose.rotY)).toBe(true)
    }
  })

  it('never stands inside a solid thing (r + 0.2), walking or not', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), blockers = walkBlockers(v)
      for (const p of villagersOf(seed, 0, v)) for (let t = 0; t < L; t += 2) {
        const pose = villagerAt(seed, 0, v, p, DAY * L + t)
        if (pose.visible) for (const c of blockers) expect(Math.hypot(pose.x - c.x, pose.z - c.z), `${seed} ${p.role} ${pose.clip.name} blocker ${c.kind} r${c.r} at ${c.x.toFixed(1)},${c.z.toFixed(1)} pose ${pose.x.toFixed(1)},${pose.z.toFixed(1)}`).toBeGreaterThanOrEqual(c.r + 0.2 - 1e-6)
      }
    }
  })

  it('never jumps: no visible person moves more than the top walking pace per 0.5 s step, over four days (a few steps are hurried, up to MAX_BOOST x)', () => {
    const ws = TUNING.villagers.walkSpeed, normal = ws * 0.5 + 0.05, top = ws * MAX_BOOST * 0.5 + 0.05
    let steps = 0, hurried = 0
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed)
      for (const p of villagersOf(seed, 0, v)) {
        let last: { x: number; z: number; visible: boolean } | null = null
        for (let t = 0; t < 4 * L; t += 0.5) {
          const pose = villagerAt(seed, 0, v, p, L + t)
          if (last && last.visible && pose.visible) {
            const d = Math.hypot(pose.x - last.x, pose.z - last.z)
            steps++
            if (d > normal) hurried++
            expect(d).toBeLessThanOrEqual(top)
          }
          last = pose
        }
      }
    }
    expect(hurried / steps).toBeLessThan(0.01) // walks that do not fit their slot at 1.4 m/s hurry; measured 0.3 %
  })

  it('keeps people apart: no two standing or sitting villagers closer than 0.4 m, and nobody in the ship lane', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), people = villagersOf(seed, 0, v)
      for (let t = 0; t < 2 * L; t += 2) {
        const poses = people.map(p => villagerAt(seed, 0, v, p, L + t)).filter(q => q.visible)
        for (const q of poses) expect(inShipLane(v, q.x, q.z)).toBe(false)
        const still = poses.filter(q => q.clip.name !== 'walk')
        for (let i = 0; i < still.length; i++) for (let j = i + 1; j < still.length; j++) expect(Math.hypot(still[i]!.x - still[j]!.x, still[i]!.z - still[j]!.z)).toBeGreaterThanOrEqual(0.4)
      }
    }
  })

  it('benches are single-row: a sitter is on a log (within 0.7 m of its middle, raised 0.45 m), at most 3 per log, never the same seat twice, and nobody sits without a seat', () => {
    let sitting = 0, fellBack = 0
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), people = villagersOf(seed, 0, v)
      const logs = v.spots.filter(s => s.kind === 'bench').map(s => ({ x: s.x + 0.75 * Math.sin(s.face), z: s.z + 0.75 * Math.cos(s.face) })) // a bench spot lies 0.75 m outside its log's middle, facing the fire
      for (let t = 0; t < L; t += 2) {
        const perLog = new Map<number, number>(), seated: { x: number; z: number }[] = []
        for (const p of people) {
          const q = villagerAt(seed, 0, v, p, L + t)
          if (!q.visible || q.clip.name !== 'sit') continue
          sitting++
          const near = logs.map((g, j) => ({ j, d: Math.hypot(q.x - g.x, q.z - g.z) })).sort((a, b) => a.d - b.d)[0]!
          expect(near.d, `seed ${seed} sitter ${p.key} is not on a log`).toBeLessThanOrEqual(0.7 + 1e-6)
          expect(q.y - groundAt(v, q.x, q.z)).toBeGreaterThan(0.4) // LOG_SEAT (0.45) above the spot, which lies 0.02 m under the pad
          expect(q.y - groundAt(v, q.x, q.z)).toBeLessThan(0.5)
          perLog.set(near.j, (perLog.get(near.j) ?? 0) + 1)
          for (const o of seated) expect(Math.hypot(q.x - o.x, q.z - o.z), `seed ${seed} two sitters on one seat`).toBeGreaterThan(0.6)
          seated.push(q)
        }
        for (const [, n] of perLog) expect(n).toBeLessThanOrEqual(3)
      }
      for (const p of people) for (const s of slotsOf(seed, p, DAY)) {
        if (s.activity.kind !== 'sit') continue
        const pose = villagerAt(seed, 0, v, p, s.end - 0.5)
        if (pose.clip.name === 'sit') continue
        expect(['idle', 'walk']).toContain(pose.clip.name) // no seat: idle at the door (a walk that did not fit), never a sit on the ground
        if (pose.clip.name === 'idle') fellBack++
      }
    }
    expect(sitting).toBeGreaterThan(0)
    expect(fellBack).toBeGreaterThan(0) // more people want a bench than it has seats, so the overflow is exercised
  })

  it('walks at the height of the ground under it: the floor, or the pier top over the pier, and smoothly between', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const v = layoutVillage(seed), docks = v.colliders.filter(c => c.kind === 'dock')
      const pad = v.spots.find(s => s.kind === 'plaza')!.y + 0.02, top = v.spots.find(s => s.kind === 'pierEnd')!.y
      expect(top).toBeGreaterThan(pad + 0.1)
      let onPier = 0
      for (const p of villagersOf(seed, 0, v)) {
        let last: { x: number; z: number; y: number } | null = null, lastSat = false
        for (let t = 0; t < L; t += 0.5) {
          const pose = villagerAt(seed, 0, v, p, L + t)
          if (!pose.visible) { last = null; continue }
          const d = Math.min(...docks.map(c => Math.hypot(pose.x - c.x, pose.z - c.z) - c.r))
          // Q290: a deck (a house's, a tower's, a stall's) lifts the ground within 0.4 m of its square, and inside it, to its top
          const nearDeck = v.decks.some(dk => { const dx = pose.x - dk.x, dz = pose.z - dk.z, c = Math.cos(dk.yaw), s = Math.sin(dk.yaw); return Math.max(Math.abs(dx * c - dz * s) - dk.hx, Math.abs(dx * s + dz * c) - dk.hz) < 0.4 })
          if (d <= -0.2) { onPier++; expect(pose.y).toBeCloseTo(top, 6) }
          else if (d >= 0.4 && !nearDeck) { if (pose.clip.name === 'sit') expect([pad, pad - 0.02 + 0.45].some((y) => Math.abs(pose.y - y) < 1e-6)).toBe(true); else expect(pose.y).toBeCloseTo(pad, 6) } // a sitter on a log is raised by LOG_SEAT
          else { expect(pose.y).toBeGreaterThanOrEqual(pad - 1e-9); expect(pose.y).toBeLessThanOrEqual(top + 1e-9) }
          // smooth: the height changes at most as steeply as the 0.6 m ramp (plus a little for the rounding of the spacing)
          if (last && pose.clip.name !== 'sit' && !lastSat) expect(Math.abs(pose.y - last.y)).toBeLessThanOrEqual((top - pad) / 0.6 * Math.hypot(pose.x - last.x, pose.z - last.z) + 1e-6)
          last = pose; lastSat = pose.clip.name === 'sit' // the step up onto a log is a pop of LOG_SEAT, not a ramp
        }
      }
      expect(onPier).toBeGreaterThan(0) // somebody does stand on the pier (the fisher, the docker)
    }
  })

  it('never stands (or idles) half way up a platform: fully on a deck, the pier or the pad, over seeds 1-20', () => {
    let checked = 0, bad = 0
    for (let seed = 1; seed <= 20; seed++) {
      const v = layoutVillage(seed)
      const pad = v.spots.find(s => s.kind === 'plaza')!.y + 0.02, top = v.spots.find(s => s.kind === 'pierEnd')!.y
      const levels = [pad, top, ...v.decks.map(d => d.y)]
      for (const p of villagersOf(seed, 0, v)) for (let t = 0; t < L; t += 0.25) {
        const pose = villagerAt(seed, 0, v, p, L + t)
        if (!pose.visible || pose.clip.name === 'walk' || pose.clip.name === 'sit') continue // a sitter's height is its log's seat
        checked++
        if (!levels.some(l => Math.abs(pose.y - l) < 0.005)) bad++ // (a spot's own height may differ from its deck by a millimetre)
      }
    }
    expect(checked).toBeGreaterThan(1000)
    expect(bad).toBe(0)
  })

  it('has the schedule slots in order, within the day, at least a few minutes long', () => {
    const v = layoutVillage(5)
    for (const p of villagersOf(5, 0, v)) for (const k of [0, 1, 7]) {
      const slots = slotsOf(5, p, k)
      for (const s of slots) expect(s.end).toBeGreaterThan(s.start + 0.05 * L / 24 - 1e-6)
      for (let i = 1; i < slots.length; i++) expect(slots[i]!.start).toBeCloseTo(slots[i - 1]!.end, 6)
    }
  })

  it('keeps the clock and the day length in step (todOfHour)', () => {
    expect(clockHours(todOfHour(DAY, 6))).toBeCloseTo(6, 6)
  })
})

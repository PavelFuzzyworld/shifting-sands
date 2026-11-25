// Q664 (Pavel 2026-11-24: "please, that is a wonderful addition"): CAST the hireable villagers. Left to `personSkills` alone, a world might offer no Haggler or no All-rounder (seed 1 had neither) and a third of the people have no trait,
// so every world casts its Inns: ONE `Cast` (villager key -> skills) per world, the single source of those people's skills (the Inn's list, the saved hire, the Crew tab and the crew's skills all read it: `hireSkills`, `hireCandidates`).
// THE RULE. The four good specialists (Speed demon = Pilot 5, Sharpshooter = Fighter 5, Haggler = Trader 5, Tinkerer = Engineer 5, the other skills 1..TUNING.skills.cast.otherMax) and ONE All-rounder (every skill >= allRound) are placed so:
//  - the All-rounder lives in the village FARTHEST from the home village (village 0), the one the player reaches last;
//  - the home village (0, which never loses anyone and hires from the start) gets ONE specialist, so an early hire exists;
//  - the other three specialists go to three DIFFERENT villages, neither home nor the farthest one (nearest first) when the world has 5+ villages; with fewer, the villages are reused round-robin;
//  - which specialist goes where is drawn from the seed; each cast person is one of the first `hireShown` of their village's `hireOrder` (a drawn slot), so they are on the Inn's list from the start; a village with no free slot passes its person on to the next village, and only a world with no free slot anywhere drops them; everyone else stays random.
// Pure, no clock, deterministic from the seed and the village positions. The hand-placed final world (Q208 / Q269) can name exact people: replace `castOf`'s result for that world (a Map key -> skills) and nothing else changes.
import { hashString, stream } from './rng.ts'
import { SKILL_IDS, type SkillId, type SkillSet } from './skills.ts'
import { hireOrder } from './hiring.ts'
import { TUNING } from './tuning.ts'
import { villagersOf, type Villager } from './villagers.ts'
import type { Village } from './village.ts'

/** The cast: a villager's key (`v<vi>:<idx>`) -> their skills, for the cast people only. */
export type Cast = ReadonlyMap<string, SkillSet>
/** What a cast needs of a world. */
export interface CastWorld { seed: number; villages: readonly { village: Village }[] }

/** A specialist's skills: `skill` at the cast level, the others 1..otherMax. */
export function specialistSkills(seed: number, key: string, skill: SkillId): SkillSet {
  const r = stream(seed, `cast:${key}`), { specialist, otherMax } = TUNING.skills.cast
  return Object.fromEntries(SKILL_IDS.map((k) => [k, k === skill ? specialist : 1 + Math.floor(r() * otherMax)])) as SkillSet
}
/** The All-rounder's skills: every skill at the cast level, `allRounderExtra` points more in one random skill. */
export function allRounderSkills(seed: number, key: string): SkillSet {
  const r = stream(seed, `cast:${key}`), { allRounder, allRounderExtra } = TUNING.skills.cast
  const out = Object.fromEntries(SKILL_IDS.map((k) => [k, allRounder])) as SkillSet, fav = SKILL_IDS[Math.floor(r() * SKILL_IDS.length)]!
  out[fav] = Math.min(TUNING.skills.max, out[fav] + allRounderExtra)
  return out
}

/** The village that gets each cast person: `specialists[i]` is where skill SKILL_IDS[i]'s specialist lives, `allRounder` the All-rounder's. */
export function castVillages(seed: number, centres: readonly { cx: number; cz: number }[]): { specialists: number[]; allRounder: number } {
  const n = centres.length, home = centres[0]
  if (!home || n === 1) return { specialists: SKILL_IDS.map(() => 0), allRounder: 0 }
  const dist = (i: number): number => Math.hypot(centres[i]!.cx - home.cx, centres[i]!.cz - home.cz)
  const far = Array.from({ length: n - 1 }, (_, i) => i + 1).sort((a, b) => dist(b) - dist(a) || a - b)[0]!
  const mid = Array.from({ length: n }, (_, i) => i).filter((i) => i !== 0 && i !== far).sort((a, b) => dist(a) - dist(b) || a - b)
  const order = SKILL_IDS.map((_, i) => ({ i, h: hashString(`${seed}:cast:order:${i}`) })).sort((a, b) => a.h - b.h || a.i - b.i).map((x) => x.i) // who goes first (home), then the near-to-far villages
  const specialists: number[] = []
  order.forEach((skill, rank) => { specialists[skill] = rank === 0 ? 0 : (mid.length ? mid[(rank - 1) % mid.length]! : far) })
  return { specialists, allRounder: far }
}

/** The cast of a world: who is cast where (see the rule above), as key -> skills. */
export function buildCast(world: CastWorld): Cast {
  const { seed } = world, where = castVillages(seed, world.villages.map((w) => w.village)), out = new Map<string, SkillSet>()
  const rosters = world.villages.map((w, vi) => villagersOf(seed, vi, w.village))
  const place = (vi: number, tag: string, make: (key: string) => SkillSet): void => {
    for (let k = 0; k < rosters.length; k++) { // (a village with no free slot passes the person on to the next village, round-robin; only a world with no free slot at all drops them)
      const at = (vi + k) % rosters.length
      const shown: Villager[] = hireOrder(seed, at, rosters[at]!, []).slice(0, TUNING.skills.hireShown).filter((p) => !out.has(p.key))
      if (!shown.length) continue
      const p = shown[hashString(`${seed}:${at}:cast:slot:${tag}`) % shown.length]!
      out.set(p.key, make(p.key))
      return
    }
  }
  SKILL_IDS.forEach((skill, i) => place(where.specialists[i]!, skill, (key) => specialistSkills(seed, key, skill)))
  place(where.allRounder, 'allRounder', (key) => allRounderSkills(seed, key))
  return out
}
const memo = new WeakMap<object, Cast>()
/** The world's cast, built once per world (a world's `villages` list). */
export function castOf(world: CastWorld): Cast {
  let c = memo.get(world.villages)
  if (!c) { c = buildCast(world); memo.set(world.villages, c) }
  return c
}

/** Harold's village (Q660: the village nearest the home village, other than home); -1 in a world with one village. src/sim/characters.ts buildHarold uses it. */
export function haroldVillageIndex(villages: readonly { village: { cx: number; cz: number } }[]): number {
  const w0 = villages[0]
  let vi = -1, best = Infinity
  if (!w0) return vi
  villages.forEach((w, i) => { if (i === 0) return; const d = Math.hypot(w.village.cx - w0.village.cx, w.village.cz - w0.village.cz); if (d < best) { best = d; vi = i } })
  return vi
}

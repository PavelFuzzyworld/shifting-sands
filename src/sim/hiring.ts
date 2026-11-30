// Q657 slice 3 / Q406 (Pavel 2026-11-17: hires are REAL villagers of the village, not the mayor / storekeeper / mechanic speakers, up to 3 shown, deterministic, hiring takes them out of the village; the cut is the hire formula haggled by the crew's
// best Trader; the traits are SHOWN before hiring, 2026-11-23; 2026-11-24: when every Mate spot is taken the hire rows are greyed with the reason, nobody is pushed out silently). Pure: no engine, no DOM; the words are in src/content/skills.ts, the game
// (src/main.ts) runs it. A hire is a villager (home village `vi`, their number `idx` in its roster, key `v<vi>:<idx>`), takes the lowest free Mate spot (a spot holds a traveller OR a hire), is paid a cut of every income (src/sim/purse.ts earn: the
// hires first, then the working travellers) and goes home when let go, when a ship has no spot for them, or when a fight is lost. Their skills are never saved: `hireSkills` gives them again from the key (`personSkills`, or the world's cast, src/sim/cast.ts, Q664). Saved per world seed under its own key
// (`hiresKey`); the purse's own key keeps `hires: []` so 0.7.0 still reads it.
import { traitsOf, cutOf, haggledCut, personSkills, type SkillSet, type Trait } from './skills.ts'
import { hashString } from './rng.ts'
import { personName, speakersOf } from './speakers.ts'
import { TUNING } from './tuning.ts'
import type { Cast } from './cast.ts'
import type { Hire } from './purse.ts'
import type { Villager } from './villagers.ts'

/** The villager's identity key (`v<vi>:<idx>`, Villager.key): skills, name and model follow it everywhere. */
export const hireKey = (h: Pick<Hire, 'vi' | 'idx'>): string => `v${h.vi}:${h.idx}`
/** A hire's skills (the same in every game of this world). */
export const hireSkills = (seed: number, h: Pick<Hire, 'vi' | 'idx'>, cast?: Cast): SkillSet => cast?.get(hireKey(h)) ?? personSkills(seed, hireKey(h))

/** A villager who can be hired: who, their model, skills, traits. The cut is for the crew that hires (`hireCut`). */
export interface HireCandidate { vi: number; idx: number; key: string; model: string; name: string; skills: SkillSet; traits: Trait[]; /** Q660: a character's title (their name above is already theirs). */ title?: string }

/** Everyone of village `vi` who can be hired, in the fixed order drawn from the seed and the village (not cut to the Inn's few): the BASE roster (the people who came home later, `v<vi>:r<id>`, are not villagers to hire) less the speakers (mayor, storekeeper, mechanic) and less the ones already hired. `roster` = the village's FULL roster (villagersOf, hired people included: the speakers are chosen from all of it). */
export function hireOrder(seed: number, vi: number, roster: readonly Villager[], hired: readonly Pick<Hire, 'vi' | 'idx'>[]): Villager[] {
  const speaking = new Set(speakersOf(seed, vi, roster).map((s) => s.key)), gone = new Set(hired.map(hireKey))
  return roster.filter((p) => !p.key.includes(':r') && !speaking.has(p.key) && !gone.has(p.key))
    .map((p) => ({ p, h: hashString(`${seed}:${vi}:hire:${p.index}`) }))
    .sort((a, b) => a.h - b.h || a.p.index - b.p.index)
    .map(({ p }) => p)
}

/** The people of village `vi` the Inn shows (at most TUNING.skills.hireShown, the first of `hireOrder`), so a person who is hired makes room for the next in line. `cast` (src/sim/cast.ts, Q664) names the people the world casts as specialists; without it everyone has `personSkills`. `names` (Q660: src/sim/characters.ts) gives a character their own name and title. */
export function hireCandidates(seed: number, vi: number, roster: readonly Villager[], hired: readonly Pick<Hire, 'vi' | 'idx'>[], n: number = TUNING.skills.hireShown, cast?: Cast, names?: ReadonlyMap<string, { name: string; title: string }>, /** Q769: people never offered (the lighthouse builder: he has his own job) */ notFor?: ReadonlySet<string>): HireCandidate[] {
  return hireOrder(seed, vi, roster, hired).filter((p) => !notFor?.has(p.key)).slice(0, Math.max(0, n))
    .map((p) => { const skills = cast?.get(p.key) ?? personSkills(seed, p.key); const o = names?.get(p.key); return { vi, idx: p.index, key: p.key, model: p.model, name: o?.name ?? personName(seed, p.key, p.model).name, skills, traits: traitsOf(skills), ...(o ? { title: o.title } : {}) } })
}

/** The cut (%, may end in .5) a hire asks of every income when hired by a crew whose best Trader is `bestTrader`. */
export const hireCut = (skills: SkillSet, bestTrader: number): number => haggledCut(cutOf(skills), bestTrader)

/** The lowest Mate spot (0-based, of `spots`) holding neither a traveller (`mates[k]` >= 0) nor a hire, or -1 when none is free. */
export function freeSpot(spots: number, mates: readonly number[], hires: readonly Pick<Hire, 'spot'>[]): number {
  for (let k = 0; k < spots; k++) if ((mates[k] ?? -1) < 0 && !hires.some((h) => h.spot === k)) return k
  return -1
}
/** How many Mate spots are free. */
export const freeSpots = (spots: number, mates: readonly number[], hires: readonly Pick<Hire, 'spot'>[]): number => Array.from({ length: spots }, (_, k) => k).filter((k) => (mates[k] ?? -1) < 0 && !hires.some((h) => h.spot === k)).length
/** Why a candidate cannot be hired now, or undefined: every Mate spot is taken (free one in the Logbook's Crew tab). */
export const hireBlock = (spots: number, mates: readonly number[], hires: readonly Pick<Hire, 'spot'>[]): 'noSpot' | undefined => (freeSpot(spots, mates, hires) < 0 ? 'noSpot' : undefined)

/** Hires `c` into the lowest free spot at `cut` %: the new list (the same one when nothing is free or the person is already hired). */
export function addHire(hires: readonly Hire[], c: Pick<HireCandidate, 'vi' | 'idx'>, spots: number, mates: readonly number[], cut: number): Hire[] {
  const spot = freeSpot(spots, mates, hires)
  if (spot < 0 || hires.some((h) => h.vi === c.vi && h.idx === c.idx)) return [...hires]
  return [...hires, { vi: c.vi, idx: c.idx, spot, cut, earned: 0 }]
}
/** The hires that keep a working spot on a vessel with `spots` Mate spots (a spot past them is lost: "by spot") and the ones let go. */
export function hiresAfterSwitch(hires: readonly Hire[], spots: number): { keep: Hire[]; letGo: Hire[] } {
  return { keep: hires.filter((h) => h.spot < spots), letGo: hires.filter((h) => h.spot >= spots) }
}
/** The Mate spots after hires are settled: a spot a hire holds cannot also hold a traveller (a damaged save: the traveller stands down). The SAME array back when nothing changes. */
export function mateSpotsFor(mates: readonly number[], hires: readonly Pick<Hire, 'spot'>[]): readonly number[] {
  if (!mates.some((id, k) => id >= 0 && hires.some((h) => h.spot === k))) return mates
  const out = mates.map((id, k) => (hires.some((h) => h.spot === k) ? -1 : id))
  while (out.length && out[out.length - 1]! < 0) out.pop()
  return out
}

/** The saved hires that are still real: the villager must be a BASE, non-speaker person of that village now (a roster or world that changed leaves them out; they simply go home, silently). `rosters[vi]` = the village's full roster. */
export function validHires(seed: number, rosters: readonly (readonly Villager[])[], hires: readonly Hire[]): Hire[] {
  const speaking = rosters.map((r, vi) => new Set(speakersOf(seed, vi, r).map((s) => s.key)))
  return hires.filter((h) => rosters[h.vi]?.some((p) => p.index === h.idx && p.key === hireKey(h) && !speaking[h.vi]!.has(p.key)))
}
/** The hires, saved per world seed under their own key (older builds never read it). Cut in tenths of a percent (x.5 allowed). */
export const hiresKey = (seed: number): string => `shifting-sands:hires:v1:seed${seed}`
export const encodeHires = (hires: readonly Hire[]): string => JSON.stringify({ v: 1, h: hires.map((h) => [h.vi, h.idx, h.spot, Math.round(h.cut * 10), h.earned]) })
/** The saved hires; none for nothing / unreadable / another version. Bad rows (out of range, a village or spot twice, one villager twice) are dropped one by one. `villages` bounds the village, `maxSpot` the spot (the largest vessel's last Mate spot). */
export function decodeHires(text: string | null | undefined, villages = 1e6, maxSpot = 15): Hire[] {
  if (!text) return []
  try {
    const o = JSON.parse(text) as { v?: unknown; h?: unknown }
    if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.h)) return []
    const int = (n: unknown, lo: number, hi: number): number | undefined => (typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : undefined)
    const out: Hire[] = []
    for (const r of o.h) {
      if (!Array.isArray(r) || r.length !== 5) continue
      const [vi, idx, spot, cut10, earned] = [int(r[0], 0, villages - 1), int(r[1], 0, 1e4), int(r[2], 0, maxSpot), int(r[3], 0, 1000), int(r[4], 0, 1e9)]
      if (vi === undefined || idx === undefined || spot === undefined || cut10 === undefined || earned === undefined) continue
      if (out.some((h) => (h.vi === vi && h.idx === idx) || h.spot === spot)) continue // (one villager is one hand; a spot holds one)
      out.push({ vi, idx, spot, cut: cut10 / 10, earned })
    }
    return out
  } catch {
    return []
  }
}

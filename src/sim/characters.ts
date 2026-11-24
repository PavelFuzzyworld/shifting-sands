// Q660 (Pavel 2026-11-24; plan: characters): a CHARACTER is a villager with a ROLE: hired through the usual Inn pipeline (src/sim/hiring.ts: the cut, the Mate spot, let go, home after a lost fight, the Crew tab), but with a FIXED skill
// profile, a name and a title (src/content/characters.ts), PERKS that grow with their level, and a line of jobs. Level = jobs done against `TUNING.characterRoles.<id>.upgradeAt`. Only a character who is HIRED and WORKING a Mate spot counts (Q657).
// Slice S1a: the model, the Photographer placed at village 0, his Pilot source and the save; the photo panel and the jobs are S1b. Pure, no clock, deterministic from the seed. The cast (src/sim/cast.ts) is NOT touched: `fullCastOf` is the cast
// plus the characters' skills (what the Inn, the Crew tab and the crew's skills read), `castOf` stays exactly what it was for every seed.
import { CHARACTER_WORDS } from '../content/characters.ts'
import { castOf, type Cast, type CastWorld } from './cast.ts'
import { hireOrder, hireKey } from './hiring.ts'
import { hashString } from './rng.ts'
import { SKILL_IDS, type SkillId, type SkillSet, type SkillSource } from './skills.ts'
import { TUNING } from './tuning.ts'
import { villagersOf } from './villagers.ts'
import type { Hire } from './purse.ts'

/** The characters (append-only: a save holds them by id). */
export const CHARACTER_IDS = ['photographer', 'harold', 'photoNut', 'speedEngineer'] as const
export type CharacterId = (typeof CHARACTER_IDS)[number]
/** What a character gives while at work. */
export type Perk = { kind: 'skill'; skill: SkillId; delta: number } | { kind: 'camera' } | { kind: 'photoRange'; mul: number } | { kind: 'speed'; mul: number }
export interface CharacterDef {
  id: CharacterId
  /** 'crew' = hired and sails with you; 'local' = stays in their village (Harold, slice S2). */
  kind: 'crew' | 'local'
  /** A crew character's fixed skills. */
  skills?: SkillSet
  /** The COMPLETE perk list of each level (index 0 = level 1; a level lists what applies at it, not only what is new). */
  perks: readonly (readonly Perk[])[]
  /** The jobs done for level 2, level 3, ... */
  upgradeAt: readonly number[]
}

const P = TUNING.characterRoles.photographer
const photographerSkills = (): SkillSet => Object.fromEntries(SKILL_IDS.map((k) => [k, k === 'pilot' ? P.pilot : P.other])) as SkillSet
const pilot = (i: number): Perk => ({ kind: 'skill', skill: 'pilot', delta: P.pilotBonus[i]! })
export const CHARACTERS: Readonly<Partial<Record<CharacterId, CharacterDef>>> = {
  photographer: { id: 'photographer', kind: 'crew', skills: photographerSkills(), upgradeAt: P.upgradeAt, perks: [[{ kind: 'camera' }, pilot(0)], [{ kind: 'camera' }, pilot(1)], [{ kind: 'camera' }, pilot(2), { kind: 'photoRange', mul: P.rangeMul }]] },
  harold: { id: 'harold', kind: 'local', perks: [[], [], []], upgradeAt: [] }, // (slice S2)
}

/** One character's progress: `level` (from `done`, kept in step by `stateOf`), jobs `done`, the job asked now (a subject key, S1b) and the subjects photographed. */
export interface CharState { level: number; done: number; active?: string; photos: string[] }
export type CharStates = ReadonlyMap<CharacterId, CharState>
/** The level a count of jobs gives: 1 + the thresholds reached. */
export const levelOf = (def: Pick<CharacterDef, 'upgradeAt'>, done: number): number => 1 + def.upgradeAt.filter((n) => done >= n).length
/** A state for `done` jobs (level derived). */
export const stateOf = (def: Pick<CharacterDef, 'upgradeAt'>, done: number, active?: string, photos: string[] = []): CharState => ({ level: levelOf(def, done), done, ...(active !== undefined ? { active } : {}), photos })
/** A character's state, or a fresh one (level 1, nothing done). */
export const stateFor = (states: CharStates, id: CharacterId): CharState => states.get(id) ?? { level: 1, done: 0, photos: [] }
/** The jobs for the next level, or undefined at the top. */
export const nextAt = (def: Pick<CharacterDef, 'upgradeAt'>, done: number): number | undefined => def.upgradeAt.find((n) => done < n)

/** The characters of a world: villager key -> character. The Photographer is one of village 0's first `hireShown` people in hire order who is NOT a cast specialist (so he is on the Inn's list from the start and the cast is unchanged): drawn from the seed. */
export function buildCharacters(world: CastWorld): ReadonlyMap<string, CharacterId> {
  const out = new Map<string, CharacterId>(), w0 = world.villages[0]
  if (!w0) return out
  const cast = castOf(world), roster = villagersOf(world.seed, 0, w0.village)
  const shown = hireOrder(world.seed, 0, roster, []).slice(0, TUNING.skills.hireShown).filter((p) => !cast.has(p.key))
  if (shown.length) out.set(shown[hashString(`${world.seed}:0:character:photographer`) % shown.length]!.key, 'photographer')
  return out
}
const memo = new WeakMap<object, ReadonlyMap<string, CharacterId>>(), castMemo = new WeakMap<object, Cast>()
/** The world's characters, built once per world (a world's `villages` list). */
export function charactersOf(world: CastWorld): ReadonlyMap<string, CharacterId> {
  let c = memo.get(world.villages)
  if (!c) { c = buildCharacters(world); memo.set(world.villages, c) }
  return c
}
/** The cast WITH the characters' fixed skills: what `hireSkills` / `hireCandidates` read in the game. */
export function fullCastOf(world: CastWorld): Cast {
  let c = castMemo.get(world.villages)
  if (!c) {
    const m = new Map(castOf(world))
    for (const [key, id] of charactersOf(world)) { const s = CHARACTERS[id]?.skills; if (s) m.set(key, s) }
    c = m; castMemo.set(world.villages, c)
  }
  return c
}
const namesMemo = new WeakMap<object, ReadonlyMap<string, { name: string; title: string }>>()
/** The name and title a character's villager goes by (the Inn, the Crew tab): key -> { name, title }. Built once per `chars` map. */
export function characterNames(chars: ReadonlyMap<string, CharacterId>): ReadonlyMap<string, { name: string; title: string }> {
  let out = namesMemo.get(chars)
  if (!out) {
    const m = new Map<string, { name: string; title: string }>()
    for (const [key, id] of chars) { const w = CHARACTER_WORDS[id]; if (w) m.set(key, { name: w.name, title: w.title }) }
    out = m; namesMemo.set(chars, m)
  }
  return out
}

/** The character a hire is, if any. */
export const characterOfHire = (chars: ReadonlyMap<string, CharacterId>, h: Pick<Hire, 'vi' | 'idx'>): CharacterId | undefined => chars.get(hireKey(h))
/** The perks that apply now: the character's level in `states`, only for hires WORKING a Mate spot (`spot < spots` of the vessel). */
function workingPerks(hires: readonly Pick<Hire, 'vi' | 'idx' | 'spot'>[], chars: ReadonlyMap<string, CharacterId>, states: CharStates, spots: number): { id: CharacterId; perks: readonly Perk[] }[] {
  const out: { id: CharacterId; perks: readonly Perk[] }[] = []
  for (const h of hires) {
    const id = h.spot < spots ? characterOfHire(chars, h) : undefined, def = id ? CHARACTERS[id] : undefined
    if (!id || !def || def.kind !== 'crew') continue
    const lv = Math.min(def.perks.length, Math.max(1, stateFor(states, id).level))
    out.push({ id, perks: def.perks[lv - 1] ?? [] })
  }
  return out
}
/** The ship's skill sources the working characters add (Pilot +1 ... by level), labelled with the character's name. */
export function characterSources(hires: readonly Pick<Hire, 'vi' | 'idx' | 'spot'>[], chars: ReadonlyMap<string, CharacterId>, states: CharStates, spots: number): SkillSource[] {
  const out: SkillSource[] = []
  for (const w of workingPerks(hires, chars, states, spots)) for (const p of w.perks) if (p.kind === 'skill') out.push({ source: CHARACTER_WORDS[w.id]?.name ?? w.id, skill: p.skill, delta: p.delta })
  return out
}
/** The non-skill perks of the working characters: a camera aboard, the photo range multiplier, the speed multiplier. */
export function characterPerks(hires: readonly Pick<Hire, 'vi' | 'idx' | 'spot'>[], chars: ReadonlyMap<string, CharacterId>, states: CharStates, spots: number): { camera: boolean; photoRange: number; speedMul: number } {
  const r = { camera: false, photoRange: 1, speedMul: 1 }
  for (const w of workingPerks(hires, chars, states, spots)) for (const p of w.perks) { if (p.kind === 'camera') r.camera = true; else if (p.kind === 'photoRange') r.photoRange *= p.mul; else if (p.kind === 'speed') r.speedMul *= p.mul }
  return r
}

/** The characters' progress, saved per world seed under its own key (older builds never read it). */
export const charactersKey = (seed: number): string => `shifting-sands:characters:v1:seed${seed}`
export function encodeCharacters(states: CharStates): string {
  return JSON.stringify({ v: 1, c: [...states].map(([id, s]) => [id, s.done, s.active ?? null, s.photos]) })
}
/** The saved progress; none for nothing / unreadable / another version. A bad row (unknown character, a count out of range, one character twice) is dropped; photo keys that are not strings are dropped one by one. */
export function decodeCharacters(text: string | null | undefined): Map<CharacterId, CharState> {
  const out = new Map<CharacterId, CharState>()
  if (!text) return out
  try {
    const o = JSON.parse(text) as { v?: unknown; c?: unknown }
    if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.c)) return out
    for (const r of o.c) {
      if (!Array.isArray(r) || r.length !== 4) continue
      const [id, done, active, photos] = r as unknown[], def = CHARACTERS[id as CharacterId]
      if (typeof id !== 'string' || !(CHARACTER_IDS as readonly string[]).includes(id) || !def || out.has(id as CharacterId)) continue
      if (typeof done !== 'number' || !Number.isInteger(done) || done < 0 || done > 1e6) continue
      if (active !== null && (typeof active !== 'string' || active.length > 64)) continue
      out.set(id as CharacterId, stateOf(def, done, active ?? undefined, Array.isArray(photos) ? photos.filter((p): p is string => typeof p === 'string' && p.length <= 64).slice(0, 200) : []))
    }
  } catch { out.clear() }
  return out
}

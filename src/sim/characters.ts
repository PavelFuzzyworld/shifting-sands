// Q660 (Pavel 2026-11-24; plan: characters): a CHARACTER is a villager with a ROLE. Two kinds: a CREW character is hired through the usual Inn pipeline (src/sim/hiring.ts: the cut, the Mate spot, let go, home after a lost fight, the Crew tab) with a FIXED skill profile,
// a name and a title (src/content/characters.ts) and PERKS that grow with their level (jobs done against `upgradeAt`); a LOCAL character (Harold) stays in his village and is met at the village's Store. Only a crew character who is HIRED and WORKING a Mate spot counts (Q657).
// Q660 S2 (Pavel 2026-11-24): the Photographer is GONE (no crew character today; `CHARACTER_IDS` keeps her slot, so a save never mislabels an id: her saved row is dropped on load and a hire of her village person is an ordinary hire). HAROLD, the shopkeeper of the village nearest home
// other than home, gives the player a CAMERA (permanent, saved) with the first photo quest, 'Photograph Chubs': his progress is `stage` 0..7 (not asked / asked and the camera handed over / Chubs photographed / delivered and paid; Q715 Edith: told / head seen / photographed / paid), kept in the saved `done` count.
// Pure, no clock, deterministic from the seed. The cast (src/sim/cast.ts) is NOT touched: `fullCastOf` is the cast plus the characters' skills, `castOf` stays exactly what it was for every seed.
import { CHARACTER_WORDS } from '../content/characters.ts'
import { castOf, haroldVillageIndex, type Cast, type CastWorld } from './cast.ts'
import { hireKey, hireOrder } from './hiring.ts'
import { getLighthouses } from './lighthouses.ts'
import { speakerOf } from './speakers.ts'
import type { SkillId, SkillSet, SkillSource } from './skills.ts'
import { villagersOf } from './villagers.ts'
import type { Hire } from './purse.ts'

/** The characters (append-only: a save holds them by id). */
export const CHARACTER_IDS = ['photographer', 'harold', 'photoNut', 'speedEngineer', 'builder', 'operator'] as const
export type CharacterId = (typeof CHARACTER_IDS)[number]
/** What a character gives while at work. */
export type Perk = { kind: 'skill'; skill: SkillId; delta: number } | { kind: 'speed'; mul: number }
export interface CharacterDef {
  id: CharacterId
  /** 'crew' = hired and sails with you; 'local' = stays in their village (Harold). */
  kind: 'crew' | 'local'
  /** A crew character's fixed skills. */
  skills?: SkillSet
  /** The COMPLETE perk list of each level (index 0 = level 1; a level lists what applies at it, not only what is new). */
  perks: readonly (readonly Perk[])[]
  /** The jobs done for level 2, level 3, ... */
  upgradeAt: readonly number[]
}

export const CHARACTERS: Readonly<Partial<Record<CharacterId, CharacterDef>>> = {
  builder: { id: 'builder', kind: 'local', perks: [[]], upgradeAt: [] }, // (Q769: Otto, the village builder who rebuilds the fallen lighthouse; his stage is kept in the saved `done`, like Harold's)
  operator: { id: 'operator', kind: 'local', perks: [[]], upgradeAt: [] }, // (Q770: Walter, the retired lighthouse keeper who lights the second lighthouse, the Night Watch; his stage is kept in the saved `done`, like Otto's)
  harold: { id: 'harold', kind: 'local', perks: [[]], upgradeAt: [] }, // (no crew character exists today: the Photographer was removed, Q660 S2)
}

/** One character's progress: `level` (from `done`, kept in step by `stateOf`), jobs `done` (Harold: his stage), a job asked now and the subjects photographed (both kept for the next crew character; Harold's are empty). */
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

/** Harold's place: the village nearest village 0 (home) other than home, and the village person who speaks as its shopkeeper (src/sim/speakers.ts: the Store's face, never on the Inn's hire list). Undefined in a world with one village. */
export interface HaroldPlace { vi: number; key: string }
export function buildHarold(world: CastWorld): HaroldPlace | undefined {
  const w0 = world.villages[0]
  if (!w0) return undefined
  const vi = haroldVillageIndex(world.villages), w = world.villages[vi]
  const sp = w ? speakerOf(world.seed, vi, villagersOf(world.seed, vi, w.village), 'shopkeeper') : undefined
  return sp ? { vi, key: sp.key } : undefined
}
/** The characters of a world: villager key -> character (Harold, the shopkeeper of `buildHarold`'s village). */
export function buildCharacters(world: CastWorld): ReadonlyMap<string, CharacterId> {
  const h = buildHarold(world)
  return h ? new Map<string, CharacterId>([[h.key, 'harold']]) : new Map()
}
const haroldMemo = new WeakMap<object, { h: HaroldPlace | undefined }>()
/** Harold's village and key, built once per world. */
export function haroldOf(world: CastWorld): HaroldPlace | undefined {
  let c = haroldMemo.get(world.villages)
  if (!c) { c = { h: buildHarold(world) }; haroldMemo.set(world.villages, c) }
  return c.h
}

/** Q769 (Pavel 2026-11-29): the BUILDER's place: a brand-new villager (not the Mayor, the Store's keeper or the mechanic: no speaker) of the village nearest the fallen lighthouse, never home (village 0) and never Harold's; when no other village will do (only those two
 *  are left) only home is excluded; none in a world with no fallen lighthouse or one village. He is met on that village's MAYOR screen (src/sim/visit.ts), and is drawn as that villager the town already walks about. The person is the LAST of the village's `hireOrder` (not a speaker; preferring one who is not in the cast); the Inn never offers him (src/main.ts `builderNotForHire`, `hireCandidates`' `notFor`); the cast (src/sim/cast.ts) is untouched. */
export interface BuilderPlace { vi: number; key: string }
export function buildBuilder(world: CastWorld): BuilderPlace | undefined {
  const lh = getLighthouses(world.seed).find((l) => l.broken)
  if (!lh || world.villages.length < 2) return undefined
  const hv = haroldVillageIndex(world.villages), d = (i: number): number => Math.hypot(world.villages[i]!.village.cx - lh.x, world.villages[i]!.village.cz - lh.z)
  const all = world.villages.map((_, i) => i).filter((i) => i > 0).sort((a, b) => d(a) - d(b) || a - b)
  const cast = castOf(world)
  for (const pool of [all.filter((i) => i !== hv), all]) {
    for (const vi of pool) {
      const people = hireOrder(world.seed, vi, villagersOf(world.seed, vi, world.villages[vi]!.village), []).reverse()
      const p = people.find((q) => !cast.has(q.key)) ?? people[0]
      if (p) return { vi, key: p.key }
    }
  }
  return undefined
}
const builderMemo = new WeakMap<object, { b: BuilderPlace | undefined }>()
/** The builder's village and key, built once per world. */
export function builderOf(world: CastWorld): BuilderPlace | undefined {
  let c = builderMemo.get(world.villages)
  if (!c) { c = { b: buildBuilder(world) }; builderMemo.set(world.villages, c) }
  return c.b
}
/** Q770 (Pavel 2026-11-29: "the other lighthouse will be evil, and will attack at night ... if we don't get to that task, the lighthouse just needs a character brought to it at night"): the lighthouse OPERATOR's place: a retired keeper, a brand-new villager of the village nearest the WHOLE (non-broken) lighthouse, the Night Watch;
 *  never home (village 0), never Harold's and never the builder's village (when no other village will do, those are allowed in that order: only home is never used), and never the builder himself; none in a world with no whole lighthouse or one village. Same mechanism as `buildBuilder`: the person is the last of the village's `hireOrder` (not a speaker; preferring one who is not in the cast), the Inn never offers him. */
export interface OperatorPlace { vi: number; key: string }
export function buildOperator(world: CastWorld): OperatorPlace | undefined {
  const lh = getLighthouses(world.seed).find((l) => !l.broken)
  if (!lh || world.villages.length < 2) return undefined
  const hv = haroldVillageIndex(world.villages), bv = builderOf(world), d = (i: number): number => Math.hypot(world.villages[i]!.village.cx - lh.x, world.villages[i]!.village.cz - lh.z)
  const all = world.villages.map((_, i) => i).filter((i) => i > 0).sort((a, b) => d(a) - d(b) || a - b)
  const cast = castOf(world)
  for (const pool of [all.filter((i) => i !== hv && i !== bv?.vi), all.filter((i) => i !== bv?.vi), all]) {
    for (const vi of pool) {
      const people = hireOrder(world.seed, vi, villagersOf(world.seed, vi, world.villages[vi]!.village), []).reverse().filter((q) => q.key !== bv?.key)
      const p = people.find((q) => !cast.has(q.key)) ?? people[0]
      if (p) return { vi, key: p.key }
    }
  }
  return undefined
}
const operatorMemo = new WeakMap<object, { o: OperatorPlace | undefined }>()
/** The operator's village and key, built once per world. */
export function operatorOf(world: CastWorld): OperatorPlace | undefined {
  let c = operatorMemo.get(world.villages)
  if (!c) { c = { o: buildOperator(world) }; operatorMemo.set(world.villages, c) }
  return c.o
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
  for (const w of workingPerks(hires, chars, states, spots)) for (const p of w.perks) if (p.kind === 'skill') out.push({ source: CHARACTER_WORDS[w.id]?.name ?? w.id, skill: p.skill, delta: p.delta, kind: 'character' })
  return out
}
/** The non-skill perks of the working characters: the speed multiplier (no crew character gives one yet). */
export function characterPerks(hires: readonly Pick<Hire, 'vi' | 'idx' | 'spot'>[], chars: ReadonlyMap<string, CharacterId>, states: CharStates, spots: number): { speedMul: number } {
  const r = { speedMul: 1 }
  for (const w of workingPerks(hires, chars, states, spots)) for (const p of w.perks) if (p.kind === 'speed') r.speedMul *= p.mul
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

// ---- Photo subjects (Q660 S1b, Q677) and Harold (S2) ----
/** What can be photographed: `lh:<i>` an explored lighthouse, `v:<vi>` a found village, `train:<i>`, `ship:<id>` a trade ship, `herd:<id>`, `pet:<group>` a group of house cats, `chubs` (Harold's cat) and `edith` (Q715, the statue while half of her shows); Q342: `bigcat:<group>` a group of lions or tigers, Q801: `marina:<i>` a houseboat village, `rock:<i>` a rock village, `treehouse:<forest>:<post>` a forest's treehouse or lookout; Q802: `trophy:<id>`; and the one-per-world `pirate` (any pirate ship), `ghost` (the ghost ship) and `sandfish` (the school of sand fish). */
export type SubjectKey = `${'lh' | 'v' | 'train' | 'ship' | 'herd' | 'pet' | 'bigcat' | 'marina' | 'rock' | 'treehouse' | 'trophy'}:${string}` | 'chubs' | 'edith' | `pirate:${'small' | 'medium' | 'large'}` | `named:${string}` | 'ghost' | 'sandfish'

/** Harold's stage: 0 not asked, 1 asked (the camera is handed over, the quest is 'Photograph Chubs'), 2 Chubs photographed ('Show Harold the photo'), 3 delivered and paid;
 *  then Edith (Q715): 4 he has told her story (her place on the map, 'Photograph Edith'), 5 her head has been seen (the Logbook's clue), 6 she is photographed ('Show Harold the photo of Edith'), 7 shown and paid. Kept in his saved `done`. */
export type HaroldStage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
export const HAROLD_LAST: HaroldStage = 7
export const haroldStage = (states: CharStates): HaroldStage => Math.max(0, Math.min(HAROLD_LAST, Math.floor(states.get('harold')?.done ?? 0))) as HaroldStage
/** The states with Harold at `stage`. */
export const withHaroldStage = (states: CharStates, stage: HaroldStage): Map<CharacterId, CharState> => new Map(states).set('harold', stateOf(CHARACTERS.harold!, stage))
/** Does the player own the camera? Harold hands it over with the first photo quest (stage 1) and it is kept for good: no photo anywhere before that. */
export const hasCamera = (states: CharStates): boolean => haroldStage(states) >= 1
/** What can happen to Harold's quests: the player asks him ('ask': the Store's Harold row), a photo of Chubs is taken ('photo'), the player shows him ('show': the Store's Show Harold row);
 *  Q715: he tells Edith's story ('askEdith': the Store's Harold row again), her head is seen out of the sand ('peek'), a photo of her is taken ('photoEdith'), the player shows him ('showEdith'). */
export type HaroldEvent = 'ask' | 'photo' | 'show' | 'askEdith' | 'peek' | 'photoEdith' | 'showEdith'
/** The stages each event moves on from, and where it takes them. A photo of Edith counts whether or not her head was seen first (4 or 5). */
const HAROLD_STEPS: Record<HaroldEvent, { from: readonly HaroldStage[]; to: HaroldStage }> = {
  ask: { from: [0], to: 1 }, photo: { from: [1], to: 2 }, show: { from: [2], to: 3 },
  askEdith: { from: [3], to: 4 }, peek: { from: [4], to: 5 }, photoEdith: { from: [4, 5], to: 6 }, showEdith: { from: [6], to: 7 },
}
/** The one step function of Harold's quests: an event moves the stage on ONLY from the stages it belongs to (HAROLD_STEPS), any other event changes nothing, so no stage is skipped and nothing is paid twice. `pay` = the coins are due now (only a show: 2 -> 3, 6 -> 7). */
export function haroldStep(stage: HaroldStage, event: HaroldEvent): { stage: HaroldStage; changed: boolean; pay: boolean } {
  const s = HAROLD_STEPS[event]
  if (!s.from.includes(stage)) return { stage, changed: false, pay: false }
  return { stage: s.to, changed: true, pay: event === 'show' || event === 'showEdith' }
}

/** Q769: the builder's stage (kept in his saved `done`): 0 not asked, 1 the job is taken and Otto is at home (after a lost fight), 2 aboard, 3 the lighthouse is rebuilt. Old saves have no row: stage 0. */
export type BuilderStage = 0 | 1 | 2 | 3
export const BUILDER_LAST: BuilderStage = 3
export const builderStage = (states: CharStates): BuilderStage => Math.max(0, Math.min(BUILDER_LAST, Math.floor(states.get('builder')?.done ?? 0))) as BuilderStage
/** The states with the builder at `stage`. */
export const withBuilderStage = (states: CharStates, stage: BuilderStage): Map<CharacterId, CharState> => new Map(states).set('builder', stateOf(CHARACTERS.builder!, stage))
/** What can happen to the builder: the player asks him at the Mayor's ('ask'), takes him aboard again after a lost fight ('board'), a lost fight sends him home ('home'), the lighthouse is rebuilt ('repair'). */
export type BuilderEvent = 'ask' | 'board' | 'home' | 'repair'
const BUILDER_STEPS: Record<BuilderEvent, { from: BuilderStage; to: BuilderStage }> = { ask: { from: 0, to: 2 }, board: { from: 1, to: 2 }, home: { from: 2, to: 1 }, repair: { from: 2, to: 3 } }
/** The one step function of the builder: an event moves the stage on ONLY from the stage it belongs to; any other event changes nothing. */
export function builderStep(stage: BuilderStage, event: BuilderEvent): { stage: BuilderStage; changed: boolean } {
  const s = BUILDER_STEPS[event]
  return s.from === stage ? { stage: s.to, changed: true } : { stage, changed: false }
}

/** Q770: the operator's stage (kept in his saved `done`): 0 not asked, 1 the job is taken and Walter is at home (after a lost fight), 2 aboard, 3 the Night Watch is lit. Old saves have no row: stage 0. */
export type OperatorStage = 0 | 1 | 2 | 3
export const OPERATOR_LAST: OperatorStage = 3
export const operatorStage = (states: CharStates): OperatorStage => Math.max(0, Math.min(OPERATOR_LAST, Math.floor(states.get('operator')?.done ?? 0))) as OperatorStage
/** The states with the operator at `stage`. */
export const withOperatorStage = (states: CharStates, stage: OperatorStage): Map<CharacterId, CharState> => new Map(states).set('operator', stateOf(CHARACTERS.operator!, stage))
/** What can happen to the operator: the player asks him at the Mayor's ('ask'), takes him aboard again after a lost fight ('board'), a lost fight sends him home ('home'), he lights the lamp ('light'). */
export type OperatorEvent = 'ask' | 'board' | 'home' | 'light'
const OPERATOR_STEPS: Record<OperatorEvent, { from: OperatorStage; to: OperatorStage }> = { ask: { from: 0, to: 2 }, board: { from: 1, to: 2 }, home: { from: 2, to: 1 }, light: { from: 2, to: 3 } }
/** The one step function of the operator: an event moves the stage on ONLY from the stage it belongs to; any other event changes nothing. */
export function operatorStep(stage: OperatorStage, event: OperatorEvent): { stage: OperatorStage; changed: boolean } {
  const s = OPERATOR_STEPS[event]
  return s.from === stage ? { stage: s.to, changed: true } : { stage, changed: false }
}

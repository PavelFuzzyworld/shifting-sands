// Speakers (Q327): the person who speaks for a village in a menu. PURE: no engine, no DOM. v1 roles: the MAYOR (shown in the dock's village menu) and the SHOPKEEPER (selected now,
// shown on the Trade screen once it exists); Q377 adds the MECHANIC (the docker; speaks in the dock-build scene). A speaker is one of the village's real people (src/sim/villagers.ts, the same character model the town agent wears), chosen from the BASE
// roster only (a traveller who came home later, key `v<vi>:r<site>`, never changes who speaks), deterministic from the seed, never saved. Names come from src/content/people.ts (placeholders); every name is a MONONYM, one word, no surname (Q663).
// The portrait is an animated atlas baked from the person's model (tools/bake-portraits.mjs, src/sim/portraitAtlas.ts).
import { FEMALE_NAMES, MALE_NAMES, NON_BINARY_NAMES, ROLE_TITLE } from '../content/people.ts'
import { CIVILIANS, WORKER } from './crew.ts'
import { hashString } from './rng.ts'
import type { Villager } from './villagers.ts'

/** Append-only: ids are stable. */
export type SpeakerRole = 'mayor' | 'shopkeeper' | 'mechanic' | 'keeper'
export interface Speaker {
  role: SpeakerRole
  village: number
  /** The town person (Villager.key) who speaks. */
  key: string
  model: string
  /** One word (Q663: everybody goes by a single name). */
  name: string
}

/** The character models that can have a portrait: every model a villager can wear. */
export const PORTRAIT_MODELS: readonly string[] = [...CIVILIANS, WORKER]
/** The model's short name, the portrait image's file name and sprite id suffix: 'chars/character-male-a' -> 'character-male-a'. */
export const portraitName = (model: string): string => model.replace(/^.*\//, '')
export const portraitPath = (model: string): string => `portraits/${portraitName(model)}.png`
export const portraitSpriteId = (model: string): string => `portrait.${portraitName(model)}`

/** The player-facing title ('Mayor', 'Storekeeper'). */
export const speakerTitle = (role: SpeakerRole): string => ROLE_TITLE[role]
export const speakerName = (s: Pick<Speaker, 'name'>): string => s.name

/** Pavel 2026-11-28 ("update people.yaml to feature non-binary characters"): the share of people who are non-binary and take a gender-neutral name, whatever their model looks like. */
export const NON_BINARY_SHARE = 0.2
/** Whether the person `key` is non-binary: deterministic from the seed, its own hash (so the others keep their names). */
export const isNonBinary = (seed: number, key: string): boolean => NON_BINARY_NAMES.length > 0 && hashString(`${seed}:${key}:nb`) % 1000 < NON_BINARY_SHARE * 1000
/** A person's one name (Q663: a mononym): a non-binary person takes a gender-neutral name; otherwise it follows the model: the female-looking characters take a female name. Same hash as the first name had before, so nobody else is renamed. */
export function personName(seed: number, key: string, model: string): { name: string } {
  const names = isNonBinary(seed, key) ? NON_BINARY_NAMES : model.includes('female') ? FEMALE_NAMES : MALE_NAMES
  return { name: names[hashString(`${seed}:${key}:first`) % names.length]! }
}

const cache = new WeakMap<readonly Villager[], Map<string, Speaker[]>>()
/** The speakers of village `vi`: one per role, never the same person for two roles when the village has two or more people. `people` = villagersOf(...) (returned travellers in it are ignored). */
export function speakersOf(seed: number, vi: number, people: readonly Villager[]): Speaker[] {
  let m = cache.get(people)
  if (!m) { m = new Map(); cache.set(people, m) }
  const ck = `${seed}:${vi}`, hit = m.get(ck)
  if (hit) return hit
  const base = people.filter((p) => !p.key.includes(':r'))
  const byHash = (list: readonly Villager[], salt: string): Villager | undefined => list.length ? list[hashString(`${seed}:${vi}:${salt}`) % list.length] : undefined
  const residents = base.filter((p) => p.role === 'resident')
  const shop = base.find((p) => p.role === 'keeper') ?? byHash(residents, 'shopkeeper') ?? base.find((p) => p.role === 'fisher') ?? base.find((p) => p.role === 'docker') ?? base[0]
  const others = base.filter((p) => p !== shop), pool = residents.filter((p) => p !== shop)
  const diff = pool.filter((p) => p.model !== shop?.model)
  const mayor = byHash(diff.length ? diff : pool, 'mayor') ?? byHash(others.filter((p) => p.role === 'fisher'), 'mayor') ?? byHash(others, 'mayor') ?? shop
  const make = (role: SpeakerRole, p: Villager | undefined): Speaker[] => (p ? [{ role, village: vi, key: p.key, model: p.model, ...personName(seed, p.key, p.model) }] : [])
  const taken = new Set([mayor, shop]), free = base.filter((p) => !taken.has(p)) // Q377: the MECHANIC is the docker (the worker in overalls), else someone not already speaking for the village
  const mechanic = free.find((p) => p.role === 'docker') ?? byHash(free, 'mechanic') ?? shop
  const out = [...make('mayor', mayor), ...make('shopkeeper', shop), ...make('mechanic', mechanic)]
  m.set(ck, out)
  return out
}
/** Q238 slice 2: the keeper of houseboat village place `vi` (src/sim/marinas.ts MARINA_VI + index): one of the villagers' character models, chosen by the seed and the place; no village person (a houseboat village has none of the world's people). */
export function marinaKeeper(seed: number, vi: number): Speaker {
  const model = CIVILIANS[hashString(`${seed}:marina:${vi}:keeper`) % CIVILIANS.length]!, key = `m${vi}:keeper`
  return { role: 'keeper', village: vi, key, model, ...personName(seed, key, model) }
}
export const speakerOf = (seed: number, vi: number, people: readonly Villager[], role: SpeakerRole): Speaker | undefined => speakersOf(seed, vi, people).find((s) => s.role === role)

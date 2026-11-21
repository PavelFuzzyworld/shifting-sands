// Q395 (Pavel, 2026-11-17: "the player loses the fight and wakes up in the nearest village, without their wonderful ship, and all their crew have scattered to the wind" / "i like the crew and travellers
// stranded, but let's also make it possible for some to have been picked up/rescued and they ended up at some village, maybe their home one, maybe not"): when the player LOSES a Standoff, everyone aboard
// is scattered: the three fixed crew (src/sim/crew.ts PLAYER_CREW) and every rescued traveller aboard (src/sim/stranded.ts). Each person, on their own dice (deterministic from the world seed, the number of
// losses so far and who they are: no Math.random), was either picked up and is waiting at a village (a traveller: maybe their home one, then they simply count as home; else a found village with a dock),
// or is stranded on open ground 120..500 m from where the fight was. A stranded traveller is a camp site again (the same site id, a new place: `strayedSite`), a stranded crew member a pseudo site (id
// CREW_SITE_BASE + index: `crewSite`); both are taken aboard like any traveller (boarding, src/sim/stranded.ts stepBoarding), a crew member rejoining the crew. Someone waiting at a village comes back
// aboard when the ship lies at its dock (`rejoinAt`). Replaces the old rule "losing never costs travellers; the crew always comes back" (decisions.md Q395). Pure: no engine, no DOM; saved per world seed.
import { isOpen } from './routes.ts'
import { stream } from './rng.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { getWorld } from './world.ts'
import type { StrandedSite } from './stranded.ts'
import { CREW_MODELS, PLAYER_CREW } from './crew.ts'

/** Crew member k as a pseudo camp site has id CREW_SITE_BASE + k (travellers' ids are small: 0..count-1). */
export const CREW_SITE_BASE = 1000
export const isCrewSite = (id: number): boolean => id >= CREW_SITE_BASE
export const crewIndexOf = (id: number): number => id - CREW_SITE_BASE

/** Where a scattered person is: out in the desert, or waiting at village `vi`. */
export interface Desert { x: number; z: number; face: number }
export interface CrewOut { idx: number; desert?: Desert; vi?: number }
/** A traveller stranded again: the same site id at a new place. */
export interface Stray { id: number; x: number; z: number; face: number }
export interface Waiting { id: number; vi: number }
/** Q550: a traveller riding a trade ship (route `route`, ship `ship`) from village `from` toward `to` on their own way home (src/sim/ownWayHome.ts). */
export interface Riding { id: number; ship: number; route: number; from: number; to: number }

export interface ScatterState {
  /** Losses so far (the dice of the next scattering come from it). */
  fights: number
  crewOut: CrewOut[]
  strays: Stray[]
  waiting: Waiting[]
  /** Q550: the travellers riding the traders toward home. */
  riding: Riding[]
}
export const emptyScatter = (): ScatterState => ({ fights: 0, crewOut: [], strays: [], waiting: [], riding: [] })
export const scatterKey = (seed: number): string => `shifting-sands:scatter:v1:seed${seed}`

/** The crew indices that are aboard. */
/** The indexes of the crew aboard: the first `count` crew of the vessel (3 by default; Q497: the small ship has 2, the large 4) that are not scattered. */
export const crewAboard = (s: Pick<ScatterState, 'crewOut'>, count: number = PLAYER_CREW.length): number[] => Array.from({ length: count }, (_, i) => i).filter((i) => !s.crewOut.some((c) => c.idx === i))

export interface ScatterInput {
  /** Where the fight was. */
  x: number
  z: number
  /** The crew indices aboard and the travellers aboard (site id and home village). */
  crew: readonly number[]
  travellers: readonly { id: number; home: number }[]
  /** The villages a person can have been taken to: found, with a dock. */
  places: readonly number[]
}
export interface ScatterResult {
  crewOut: CrewOut[]
  strays: Stray[]
  waiting: Waiting[]
  /** Travellers who were taken straight home (their own village). */
  home: number[]
  /** People now waiting at villages / stranded in the desert, and the distinct villages of the first. */
  pickedUp: number
  lost: number
  at: number[]
}

/** A spot for a stranded person: on open ground (routes.ts isOpen: no rock, island, forest, rift, village or the rim) `minDist`..`maxDist` m from (x, z), `villageClear` m from every village and `spacing` m from the spots already `taken`; undefined when no try finds one. */
export function strandSpot(seed: number, x: number, z: number, rng: () => number, taken: readonly { x: number; z: number }[]): Desert | undefined {
  const S = TUNING.pirates.scatter, half = TUNING.world.size / 2, w = getWorld(seed)
  for (let k = 0; k < S.tries; k++) {
    const a = rng() * Math.PI * 2, d = S.minDist + rng() * (S.maxDist - S.minDist), face = rng() * Math.PI * 2
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d
    if (Math.max(Math.abs(px), Math.abs(pz)) > half) continue
    if (!isOpen(seed, px, pz)) continue
    if (w.villages.some((v) => Math.hypot(v.village.cx - px, v.village.cz - pz) < S.villageClear)) continue
    if (taken.some((t) => Math.hypot(t.x - px, t.z - pz) < S.spacing)) continue
    return { x: px, z: pz, face }
  }
  return undefined
}

/** Scatters everyone aboard after the `fight`-th loss (deterministic: one stream per person). A traveller with no spot to be stranded at, or no village to wait at, is simply home; a crew member with no spot waits at village 0 (the player's own). */
export function scatterPeople(seed: number, fight: number, input: ScatterInput, existing: readonly { x: number; z: number }[] = []): ScatterResult {
  const S = TUNING.pirates.scatter
  const out: ScatterResult = { crewOut: [], strays: [], waiting: [], home: [], pickedUp: 0, lost: 0, at: [] }
  const taken = [...existing]
  const wait = (vi: number): void => { out.pickedUp++; if (!out.at.includes(vi)) out.at.push(vi) }
  const stranded = (): void => { out.lost++ }
  for (const idx of input.crew) {
    const r = stream(seed, `scatter:${fight}:c${idx}`)
    const picked = r() < S.pickedUp, pick = r()
    if (picked && input.places.length) { const vi = input.places[Math.floor(pick * input.places.length) % input.places.length]!; out.crewOut.push({ idx, vi }); wait(vi); continue }
    const spot = strandSpot(seed, input.x, input.z, r, taken)
    if (spot) { taken.push(spot); out.crewOut.push({ idx, desert: spot }); stranded() } else { out.crewOut.push({ idx, vi: 0 }); wait(0) }
  }
  for (const t of input.travellers) {
    const r = stream(seed, `scatter:${fight}:t${t.id}`)
    const picked = r() < S.pickedUp, pick = r(), homeRoll = r()
    if (picked) {
      const vi = input.places.length ? input.places[Math.floor(pick * input.places.length) % input.places.length]! : t.home
      if (homeRoll < S.homeShare || vi === t.home || !input.places.length) { out.home.push(t.id); out.pickedUp++; continue } // (taken home: counted, but nobody waits)
      out.waiting.push({ id: t.id, vi }); wait(vi); continue
    }
    const spot = strandSpot(seed, input.x, input.z, r, taken)
    if (spot) { taken.push(spot); out.strays.push({ id: t.id, ...spot }); stranded() } else { out.home.push(t.id); out.pickedUp++ }
  }
  return out
}

/** Merges a scattering into the saved state (a person is in one place only: the result replaces any older entry of theirs) and counts the loss. */
export function applyScatter(s: ScatterState, r: ScatterResult): ScatterState {
  const ids = new Set([...r.strays.map((x) => x.id), ...r.waiting.map((x) => x.id), ...r.home])
  return {
    fights: s.fights + 1,
    crewOut: [...s.crewOut.filter((c) => !r.crewOut.some((n) => n.idx === c.idx)), ...r.crewOut],
    strays: [...s.strays.filter((x) => !ids.has(x.id)), ...r.strays],
    waiting: [...s.waiting.filter((x) => !ids.has(x.id)), ...r.waiting],
    riding: s.riding.filter((x) => !ids.has(x.id)),
  }
}

/** Who rejoins at village `vi` (the ship lies at its dock): the crew and travellers waiting there. */
export const waitingAt = (s: ScatterState, vi: number): { crew: number[]; travellers: number[] } =>
  ({ crew: s.crewOut.filter((c) => c.vi === vi).map((c) => c.idx), travellers: s.waiting.filter((w) => w.vi === vi).map((w) => w.id) })

/** The camp site of a stranded traveller: their own site (model, home) at the new place; no camp props (they are on their own). */
export function strayedSite(seed: number, base: StrandedSite, s: Stray): StrandedSite {
  return { ...base, x: s.x, z: s.z, y: heightAt(seed, s.x, s.z), face: s.face, camp: [] }
}
/** The pseudo camp site of a stranded crew member. */
export function crewSite(seed: number, c: CrewOut & { desert: Desert }): StrandedSite {
  return { id: CREW_SITE_BASE + c.idx, x: c.desert.x, y: heightAt(seed, c.desert.x, c.desert.z), z: c.desert.z, face: c.desert.face, model: CREW_MODELS[c.idx] ?? CREW_MODELS[0]!, camp: [], home: 0 }
}
/** The camp list's extra sites for a scatter state: the strays (their base sites moved) are made by the caller with `strayedSite`; the stranded crew are made here. */
export const crewSites = (seed: number, s: Pick<ScatterState, 'crewOut'>): StrandedSite[] =>
  s.crewOut.filter((c): c is CrewOut & { desert: Desert } => !!c.desert).map((c) => crewSite(seed, c))

// ---------- the save ----------

const r1 = (v: number): number => Math.round(v * 10) / 10
/** The save text: {v:1, n, crew:[[idx, x, z, face] | [idx, vi]], stray:[[id, x, z, face]], wait:[[id, vi]], ride?:[[id, ship, route, from, to]]} (`ride` is left out when nobody rides; Q550: an older save has none). */
export const encodeScatter = (s: ScatterState): string => JSON.stringify({
  v: 1, n: s.fights,
  crew: s.crewOut.map((c) => (c.desert ? [c.idx, r1(c.desert.x), r1(c.desert.z), r1(c.desert.face)] : [c.idx, c.vi ?? 0])),
  stray: s.strays.map((x) => [x.id, r1(x.x), r1(x.z), r1(x.face)]),
  wait: s.waiting.map((w) => [w.id, w.vi]),
  ...(s.riding.length ? { ride: s.riding.map((r) => [r.id, r.ship, r.route, r.from, r.to]) } : {}),
})

/** A saved state, or an empty one for anything missing or malformed. Ids and villages are range checked (`count` travellers, `villages`), places must lie inside the world (`limit` = half its size), and no one is in two places. */
export function decodeScatter(text: string | null | undefined, count: number, villages: number, limit: number): ScatterState {
  if (!text) return emptyScatter()
  try {
    const o = JSON.parse(text) as { v?: unknown; n?: unknown; crew?: unknown; stray?: unknown; wait?: unknown; ride?: unknown }
    if (!o || o.v !== 1 || !Array.isArray(o.crew) || !Array.isArray(o.stray) || !Array.isArray(o.wait)) return emptyScatter()
    const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
    const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) < hi
    const crewOut: CrewOut[] = [], strays: Stray[] = [], waiting: Waiting[] = [], riding: Riding[] = [], seenC = new Set<number>(), seenT = new Set<number>()
    for (const c of o.crew as unknown[]) {
      if (!Array.isArray(c) || !int(c[0], 0, CREW_MODELS.length) || seenC.has(c[0])) continue
      if (c.length === 2 && int(c[1], 0, villages)) { seenC.add(c[0]); crewOut.push({ idx: c[0], vi: c[1] }) }
      else if (c.length === 4 && c.slice(1).every(num) && Math.abs(c[1]) <= limit && Math.abs(c[2]) <= limit) { seenC.add(c[0]); crewOut.push({ idx: c[0], desert: { x: c[1], z: c[2], face: c[3] } }) }
    }
    for (const s of o.stray as unknown[]) {
      if (!Array.isArray(s) || s.length !== 4 || !int(s[0], 0, count) || seenT.has(s[0]) || !s.slice(1).every(num) || Math.abs(s[1]) > limit || Math.abs(s[2]) > limit) continue
      seenT.add(s[0]); strays.push({ id: s[0], x: s[1], z: s[2], face: s[3] })
    }
    for (const w of o.wait as unknown[]) {
      if (!Array.isArray(w) || w.length !== 2 || !int(w[0], 0, count) || seenT.has(w[0]) || !int(w[1], 0, villages)) continue
      seenT.add(w[0]); waiting.push({ id: w[0], vi: w[1] })
    }
    if (Array.isArray(o.ride)) for (const r of o.ride as unknown[]) {
      if (!Array.isArray(r) || r.length !== 5 || !int(r[0], 0, count) || seenT.has(r[0]) || !int(r[1], 0, 1e6) || !int(r[2], 0, 1e6) || !int(r[3], 0, villages) || !int(r[4], 0, villages) || r[3] === r[4]) continue
      seenT.add(r[0]); riding.push({ id: r[0], ship: r[1], route: r[2], from: r[3], to: r[4] })
    }
    return { fights: int(o.n, 0, 1e6) ? (o.n as number) : 0, crewOut, strays, waiting, riding }
  } catch {
    return emptyScatter()
  }
}

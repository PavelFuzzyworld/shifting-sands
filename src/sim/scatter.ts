// Q395 (Pavel, 2026-11-17: "the player loses the fight and wakes up in the nearest village, without their wonderful ship, and all their crew have scattered to the wind" / "i like the crew and travellers
// stranded, but let's also make it possible for some to have been picked up/rescued and they ended up at some village, maybe their home one, maybe not"): when the player LOSES a Standoff, everyone aboard
// is scattered: every rescued traveller aboard (src/sim/stranded.ts; Q608: the fixed crew were removed, the captain is the player and wakes at the village). Each person, on their own dice (deterministic from the world seed, the number of
// losses so far and who they are: no Math.random), was either picked up and is waiting at a village (a traveller: maybe their home one, then they simply count as home; else a found village with a dock),
// or is stranded on open ground 120..500 m from where the fight was. A stranded traveller is a camp site again (the same site id, a new place: `strayedSite`), taken aboard like any traveller
// (boarding, src/sim/stranded.ts stepBoarding). Someone waiting at a village comes back
// aboard when the ship lies at its dock (`rejoinAt`). Replaces the old rule "losing never costs travellers; the crew always comes back" (decisions.md Q395). Pure: no engine, no DOM; saved per world seed.
import { isOpen } from './routes.ts'
import { marinaNear } from './marinas.ts'
import { stream } from './rng.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { getWorld } from './world.ts'
import type { StrandedSite } from './stranded.ts'

/** A spot out in the desert where a scattered person is stranded. */
export interface Desert { x: number; z: number; face: number }
/** A traveller stranded again: the same site id at a new place. */
export interface Stray { id: number; x: number; z: number; face: number }
/** `tv` (Q621): the traveller was handed to the travelling pool (src/sim/folk.ts): they have no trade route home, so they move by runner and train like the pool's villagers; `vi` is where they last waited. `mv`: right now they are on the move (not saved: the pool says so each tick); a moving traveller is not at `vi` (not drawn there, not offered a ride). */
export interface Waiting { id: number; vi: number; tv?: boolean; mv?: boolean }
/** Q550: a traveller riding a trade ship (route `route`, ship `ship`) from village `from` toward `to` on their own way home (src/sim/ownWayHome.ts). */
export interface Riding { id: number; ship: number; route: number; from: number; to: number }

export interface ScatterState {
  /** Losses so far (the dice of the next scattering come from it). */
  fights: number
  strays: Stray[]
  waiting: Waiting[]
  /** Q550: the travellers riding the traders toward home. */
  riding: Riding[]
}
export const emptyScatter = (): ScatterState => ({ fights: 0, strays: [], waiting: [], riding: [] })
export const scatterKey = (seed: number): string => `shifting-sands:scatter:v1:seed${seed}`

export interface ScatterInput {
  /** Where the fight was. */
  x: number
  z: number
  /** The travellers aboard (site id and home village). */
  travellers: readonly { id: number; home: number }[]
  /** The villages a person can have been taken to: found, with a dock. */
  places: readonly number[]
}
export interface ScatterResult {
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
    if (!isOpen(seed, px, pz) || marinaNear(seed, px, pz, 10)) continue // (Q238: not in a houseboat village)
    if (w.villages.some((v) => Math.hypot(v.village.cx - px, v.village.cz - pz) < S.villageClear)) continue
    if (taken.some((t) => Math.hypot(t.x - px, t.z - pz) < S.spacing)) continue
    return { x: px, z: pz, face }
  }
  return undefined
}

/** Scatters everyone aboard after the `fight`-th loss (deterministic: one stream per person). A traveller with no spot to be stranded at, or no village to wait at, is simply home. */
export function scatterPeople(seed: number, fight: number, input: ScatterInput, existing: readonly { x: number; z: number }[] = []): ScatterResult {
  const S = TUNING.pirates.scatter
  const out: ScatterResult = { strays: [], waiting: [], home: [], pickedUp: 0, lost: 0, at: [] }
  const taken = [...existing]
  const wait = (vi: number): void => { out.pickedUp++; if (!out.at.includes(vi)) out.at.push(vi) }
  const stranded = (): void => { out.lost++ }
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
    strays: [...s.strays.filter((x) => !ids.has(x.id)), ...r.strays],
    waiting: [...s.waiting.filter((x) => !ids.has(x.id)), ...r.waiting],
    riding: s.riding.filter((x) => !ids.has(x.id)),
  }
}

/** Who can rejoin at village `vi` (the ship lies at its dock): the travellers waiting there. */
export const waitingAt = (s: ScatterState, vi: number): { travellers: number[] } => ({ travellers: s.waiting.filter((w) => w.vi === vi && !w.mv).map((w) => w.id) })

/** The camp site of a stranded traveller: their own site (model, home) at the new place; no camp props (they are on their own). */
export function strayedSite(seed: number, base: StrandedSite, s: Stray): StrandedSite {
  return { ...base, x: s.x, z: s.z, y: heightAt(seed, s.x, s.z), face: s.face, camp: [] }
}

// ---------- the save ----------

const r1 = (v: number): number => Math.round(v * 10) / 10
/** The save text: {v:1, n, crew:[], stray:[[id, x, z, face]], wait:[[id, vi]], ride?:[[id, ship, route, from, to]]} (`ride` is left out when nobody rides; Q550: an older save has none). `crew` is always empty since Q608 (it held the scattered fixed crew; kept so older builds read the save). */
export const encodeScatter = (s: ScatterState): string => JSON.stringify({
  v: 1, n: s.fights,
  crew: [],
  stray: s.strays.map((x) => [x.id, r1(x.x), r1(x.z), r1(x.face)]),
  wait: s.waiting.map((w) => [w.id, w.vi]),
  ...(s.waiting.some((w) => w.tv) ? { pool: s.waiting.filter((w) => w.tv).map((w) => w.id) } : {}), // (Q621: who is in the travelling pool; a separate field so an older copy of the game still reads `wait`)
  ...(s.riding.length ? { ride: s.riding.map((r) => [r.id, r.ship, r.route, r.from, r.to]) } : {}),
})

/** A saved state, or an empty one for anything missing or malformed. Ids and villages are range checked (`count` travellers, `villages`), places must lie inside the world (`limit` = half its size), and no one is in two places. Q608: the `crew` entries of an older save (the scattered fixed crew, removed) are ignored. */
export function decodeScatter(text: string | null | undefined, count: number, villages: number, limit: number): ScatterState {
  if (!text) return emptyScatter()
  try {
    const o = JSON.parse(text) as { v?: unknown; n?: unknown; crew?: unknown; stray?: unknown; wait?: unknown; ride?: unknown; pool?: unknown }
    if (!o || o.v !== 1 || !Array.isArray(o.stray) || !Array.isArray(o.wait)) return emptyScatter()
    const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
    const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) < hi
    const strays: Stray[] = [], waiting: Waiting[] = [], riding: Riding[] = [], seenT = new Set<number>()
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
    const pool = new Set(Array.isArray(o.pool) ? (o.pool as unknown[]) : [])
    for (const w of waiting) if (pool.has(w.id)) w.tv = true
    return { fights: int(o.n, 0, 1e6) ? (o.n as number) : 0, strays, waiting, riding }
  } catch {
    return emptyScatter()
  }
}

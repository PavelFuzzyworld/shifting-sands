// Q771 (Pavel 2026-11-29): the three NAMED pirate ships, Romulus, Little Horn and Ursula. Large pirate ships (like the line's), each with a haunt (a short patrol beat) INSIDE the south-west storm region that the pirate line shuts off
// (src/sim/pirateLine.ts: seed 1 only; another seed has no region, so no haunts and no named ships). They exist ONLY once the story flag `stormLifted` is set (the lighthouses are lit and the storm has lifted) and not once the pirate
// base is destroyed (`baseDestroyed`): `namedOn`. The player learns of one only by SEEING it (a title scene, a Log line, a Quests row 'Sink <name>' with a waypoint to its haunt); it is beaten ONLY by sinking (src/sim/fight.ts: it never
// strikes its colours; src/sim/pirates.ts endEngage: nothing else ends its fight but sinking, escaping, or the player's loss) and never comes back; any Mayor pays a bounty for each one sunk (one row pays everything owed).
// Pure: no engine, no DOM. The ships are plain `Pirate`s in the world's `Pirates` (the pirates step them like the others); this module owns where they live (`namedHaunts`), the crews' tilt (`NAMED_SHIPS`), what the player has done
// (`NamedBook`: seen / sunk / paid) and its own save (`namedKey`: older builds never read it; `encodePirates` leaves the named ships out). src/main.ts feeds it.
import { namedName, piratesText } from '../content/pirates.ts'
import { NAMED_BASE, NAMED_COUNT, afterId, afterSlot, isAfterBand, isNamedBand } from './namedIds.ts'
import { isOpenSteer } from './openSteer.ts'
import { cutOffRegion, inRegion, regionDepth } from './pirateLine.ts'
import { afterFromRow, afterShip, freeBeatSpot, namedFromRow, namedShip, pirateRow, type Pirate, type Pirates } from './pirates.ts'
import type { PhotoChoice } from './photoRequests.ts'
import type { QuestRow } from './quests.ts'
import { buildLeg, type Leg } from './routes.ts'
import { stream } from './rng.ts'
import { baseDown, type StoryFlags } from './story.ts'
import { TUNING } from './tuning.ts'

export { NAMED_BASE, NAMED_COUNT, isNamedBand, isAfterBand }

// ---------- the ships ----------

/** What makes one named ship its own: the crew's skills (the three a pirate crew has; there is no Trader) and the one-word tilt they spell. Every named ship has the same hull (a pirateLarge); the crew is what differs. Total points the same (9) as a typical large band's crew.
 *  gunnery: the Fighter hits harder (+4 % per point, src/sim/skills.ts fighterHitBonus). helm: the Pilot sails faster and turns sharper (TUNING.battle.skill.pilot: speed, acceleration, turning, per point). repair: the Engineer mends the hull quicker (Patch and Brace cool down sooner, TUNING.battle.skill.engineer). */
export interface NamedShipDef { skills: { pilot: number; fighter: number; engineer: number }; tilt: 'gunnery' | 'helm' | 'repair' }
export const NAMED_SHIPS: readonly NamedShipDef[] = [
  { tilt: 'gunnery', skills: { pilot: 2, fighter: 5, engineer: 2 } }, // Romulus
  { tilt: 'helm', skills: { pilot: 5, fighter: 2, engineer: 2 } }, // Little Horn
  { tilt: 'repair', skills: { pilot: 2, fighter: 2, engineer: 5 } }, // Ursula
]
/** The crew skills of band `id` in a fight and on the spyglass: a named ship's from the table, any other band's from its dice (src/sim/skills.ts pirateSkills; `drawn` is that function's answer for the band). */
export const crewOfBand = (id: number, drawn: () => { pilot: number; fighter: number; engineer: number }): { pilot: number; fighter: number; engineer: number } =>
  isNamedBand(id) ? { ...NAMED_SHIPS[id - NAMED_BASE]!.skills } : drawn()

// ---------- the haunts ----------

export interface Haunt {
  k: number
  /** The beat: a straight leg `TUNING.named.beat` m long through the haunt's centre. */
  leg: Leg
  /** The centre of the beat (the quest's waypoint). */
  x: number
  z: number
}
const hauntCache = new Map<string, readonly Haunt[]>()
/** How many grid searches `namedHaunts` has run (about 0.7 s each on seed 1): a test checks that a world where the named ships are off never pays for one. */
let searches = 0
export const hauntSearches = (): number => searches
/**
 * The named ships' haunts for a world seed (memoized; [] for a seed with no south-west region). The region is mostly rock and land (on seed 1 its open water is one diagonal channel and a strip along the line: probed 2026-11-29), so the search is systematic, not random tries: every open point of a `step` m grid that lies
 * at least `depth` m inside the region's line is a candidate; ship k (the dice stream 'named:haunt:k') shuffles them and takes the first whose straight beat of `beat` m (a random direction of eight, from the dice) is open water (`isOpenSteer` with `openSlack` m to spare, every
 * `step` m) and entirely inside the region, with its centre at least `apart` m from the earlier haunts' centres. A ship that finds none has no haunt (the list is then shorter: tested for seed 1).
 */
export function namedHaunts(seed: number): readonly Haunt[] {
  const R = cutOffRegion(seed)
  if (!R) return []
  const K = TUNING.named, key = `${seed}:${K.beat},${K.depth},${K.openSlack},${K.step},${K.apart}` // (a changed tuning number, the dev panel, finds new haunts)
  const hit = hauntCache.get(key)
  if (hit) return hit
  searches++
  const out: Haunt[] = [], cand: [number, number][] = []
  for (let x = R.box.x0; x <= R.box.x1; x += K.step) for (let z = R.box.z0; z <= R.box.z1; z += K.step) if (inRegion(R, x, z) && regionDepth(R, x, z) >= K.depth && isOpenSteer(seed, x, z, -1, -1, K.openSlack)) cand.push([x, z])
  for (let k = 0; k < NAMED_COUNT; k++) {
    const rng = stream(seed, `named:haunt:${k}`), order = [...cand]
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!] }
    const turn = rng() * Math.PI
    let found: Haunt | undefined
    for (const [x, z] of order) {
      if (out.some((h) => Math.hypot(h.x - x, h.z - z) < K.apart)) continue
      for (let d = 0; d < 8 && !found; d++) {
        const a = turn + (d * Math.PI) / 8, dx = Math.cos(a), dz = Math.sin(a), half = K.beat / 2, xs = [x - dx * half, x + dx * half], zs = [z - dz * half, z + dz * half]
        let ok = true
        for (let s = 0; s <= K.beat + K.step && ok; s += K.step) { const t = Math.min(s, K.beat), px = xs[0]! + dx * t, pz = zs[0]! + dz * t; ok = inRegion(R, px, pz) && isOpenSteer(seed, px, pz, -1, -1, K.openSlack) } // (the last step lands on the beat's end)
        if (ok) found = { k, leg: buildLeg(xs, zs), x, z }
      }
      if (found) break
    }
    if (found) out.push(found)
  }
  hauntCache.set(key, out)
  return out
}

// ---------- the story ----------

/** Are the named ships in the world now? Only after the storm has lifted, and not after the pirate base is destroyed. */
export const namedOn = (f: StoryFlags): boolean => f.stormLifted === true && !baseDown(f)

/** What the player has done with them (saved in the named key): `seen` = the ones whose first sight has played, `taken` = the ones sunk, `paid` = the sunk ones a Mayor has paid for. Numbers are the ship's k. */
export interface NamedBook { seen: number[]; taken: number[]; paid: number[] }
export const emptyNamedBook = (): NamedBook => ({ seen: [], taken: [], paid: [] })
const addTo = (a: readonly number[], k: number): number[] => (a.includes(k) ? [...a] : [...a, k].sort((x, y) => x - y))
/** Ship `k` has been seen for the first time: the new book, or undefined when it was known already (or `k` is no named ship). */
export const seeNamed = (b: NamedBook, k: number): NamedBook | undefined => (Number.isInteger(k) && k >= 0 && k < NAMED_COUNT && !b.seen.includes(k) ? { ...b, seen: addTo(b.seen, k) } : undefined)
/** Ship `k` has been sunk (sinking only: a named ship is never robbed or let go). Also counts as seen: you cannot sink what you never saw, but a fight is a sight. Unchanged when it was taken already. */
export const takeOut = (b: NamedBook, k: number): NamedBook => (!Number.isInteger(k) || k < 0 || k >= NAMED_COUNT || b.taken.includes(k) ? b : { ...b, seen: addTo(b.seen, k), taken: addTo(b.taken, k) })
/** The sunk ships a Mayor has not paid for yet. */
export const bountyDue = (b: NamedBook): number[] => b.taken.filter((k) => !b.paid.includes(k))
/** Every owed bounty is paid (once each): the new book and how many ships it was for. */
export function payBounty(b: NamedBook): { book: NamedBook; n: number } {
  const due = bountyDue(b)
  return due.length ? { book: { ...b, paid: [...b.paid, ...due].sort((x, y) => x - y) }, n: due.length } : { book: b, n: 0 }
}
/** All three are sunk (Q772 builds on it: the way to the pirate base). */
export const allNamedDown = (b: NamedBook): boolean => b.taken.length >= NAMED_COUNT
/** The ships the Quests menu lists: seen and not sunk, k order. */
export const huntedNamed = (b: NamedBook): number[] => b.seen.filter((k) => !b.taken.includes(k))

/** What a Mayor's screen says about the bounty: how many sunk ships are owed, the coins each, and (for one) its name. Undefined: none owed. */
export function bountyInfo(b: NamedBook, pay: number = TUNING.named.bounty): { n: number; pay: number; name?: string } | undefined {
  const due = bountyDue(b)
  return due.length ? { n: due.length, pay, ...(due.length === 1 ? { name: namedName(due[0]!) } : {}) } : undefined
}
/** The Mayor's bounty row (held: Show / Collect; `VISIT_HOLD`): one row pays everything owed (like the trophy row, src/sim/photoRequests.ts trophyChoices). */
export function bountyChoices(i: { n: number; pay: number; name?: string } | undefined): PhotoChoice[] {
  if (!i || i.n <= 0) return []
  const args = { n: i.n, pay: i.pay, total: i.n * i.pay, name: i.name }
  return [{ id: 'bountyShow', label: piratesText('bountyRow', args), desc: piratesText(i.n === 1 ? 'bountyDescOne' : 'bountyDesc', args), enabled: true, note: piratesText('bountyNote', args) }]
}
/** The Quests rows (QuestWorld.extra): 'Sink <name>' for each ship seen and not sunk, the waypoint at its haunt (not its live position), the note naming the village nearest (`near(x, z)`). Ids `wanted:<k>`. */
export function namedQuestRows(b: NamedBook, haunts: readonly Haunt[], near: (x: number, z: number) => string): QuestRow[] {
  const out: QuestRow[] = []
  for (const k of huntedNamed(b)) {
    const h = haunts.find((x) => x.k === k)
    if (!h) continue
    const name = namedName(k), village = near(h.x, h.z)
    out.push({ id: `wanted:${k}`, kind: 'wanted', label: piratesText('questSink', { name }), note: piratesText('questNote', { village }), enabled: true, target: { x: h.x, z: h.z }, village: name, what: name })
  }
  return out
}

// ---------- in the world ----------

/**
 * Puts the named ships into the world's pirates (called every pirate step; cheap): with `on`, a ship that is not there and not sunk is placed on its haunt's beat, only while the player is farther than `TUNING.named.appearClear` x the sight range from it (it
 * never appears in view; with no player it just appears). Without `on` (the base is destroyed) a living ship that is not in a fight is taken out; wrecks stay. Returns the ships added and removed (their k).
 */
export function syncNamed(st: Pirates, seed: number, book: NamedBook, on: boolean, player: { x: number; z: number } | undefined): { added: number[]; removed: number[] } {
  const added: number[] = [], removed: number[] = [], clear = TUNING.named.appearClear * TUNING.pirates.sight
  if (!on) { // (no search: a world before the lift, or after the base, never pays for the haunts)
    for (let k = 0; k < NAMED_COUNT; k++) { const i = st.ships.findIndex((p) => p.id === NAMED_BASE + k); if (i >= 0 && st.ships[i]!.state !== 'beaten' && st.ships[i]!.state !== 'engage') { st.ships.splice(i, 1); removed.push(k) } }
    return { added, removed }
  }
  for (const h of namedHaunts(seed)) {
    const id = NAMED_BASE + h.k
    const i = st.ships.findIndex((p) => p.id === id)
    if (i >= 0 || book.taken.includes(h.k)) continue
    if (player && Math.hypot(h.x - player.x, h.z - player.z) <= clear) continue
    st.ships.push(namedShip(h.k, h.leg)); added.push(h.k)
  }
  return { added, removed }
}

// ---------- after the base (Q794) ----------

/**
 * Q794 (Pavel 2026-11-29): where the after-the-base pair patrols: the beats of two of the named ships' haunts (they are free once the base is down: `namedOn` is off), inside the south-west region and on open water by the haunts' own search. Slot 0 (the small ship) takes the haunt
 * of ship k = 1 (Little Horn, the one nearest the base site on seed 1), slot 1 (the large) that of k = 0 (Romulus). A slot whose haunt was not found, and every seed with no south-west region, has none (undefined).
 */
export function afterHaunt(seed: number, slot: number): Haunt | undefined {
  const hs = namedHaunts(seed)
  return hs.find((h) => h.k === (slot === 0 ? 1 : 0))
}
/**
 * Q794: with `on` (the base is destroyed), each slot of the pair that has no ship at all (not even a wreck: a wreck's slot is refilled by `respawnAfter`) gets generation 0 on its haunt's beat, only while the player is farther than `TUNING.named.appearClear` x the sight range from it (never in view; with no player it just appears).
 * Without `on` (the dev toggle back) a living after-the-base ship that is not in a fight is taken out; wrecks stay. Returns the ids added and removed.
 */
export function syncAfter(st: Pirates, seed: number, on: boolean, player: { x: number; z: number } | undefined): { added: number[]; removed: number[] } {
  const added: number[] = [], removed: number[] = [], clear = TUNING.named.appearClear * TUNING.pirates.sight
  if (!on) {
    for (const p of [...st.ships]) if (isAfterBand(p.id) && p.state !== 'beaten' && p.state !== 'engage') { st.ships.splice(st.ships.indexOf(p), 1); removed.push(p.id) }
    return { added, removed }
  }
  for (let slot = 0; slot < 2; slot++) {
    if (st.ships.some((p) => isAfterBand(p.id) && afterSlot(p.id) === slot)) continue
    const h = afterHaunt(seed, slot)
    const along = h ? freeBeatSpot(st, h.leg, player, clear) : undefined
    if (!h || along === undefined) continue
    st.ships.push(afterShip(afterId(slot, 0), h.leg, along)); added.push(afterId(slot, 0))
  }
  return { added, removed }
}
/** The after-the-base ships of `st` (living and wrecks). */
export const afterShips = (st: Pirates): Pirate[] => st.ships.filter((p) => isAfterBand(p.id))
/** The named ships of `st`. */
export const namedShips = (st: Pirates): Pirate[] => st.ships.filter((p) => isNamedBand(p.id))

// ---------- the save ----------

export const namedKey = (seed: number): string => `shifting-sands:named:v1:seed${seed}`
/** The save: { v: 1, seen, taken, paid, ships: [pirate rows] } (the rows are `pirateRow`, src/sim/pirates.ts: a ship in a fight saves as a patrol, the fight's own save says the rest). */
export function encodeNamed(book: NamedBook, st: Pirates): string {
  return JSON.stringify({ v: 1, seen: book.seen, taken: book.taken, paid: book.paid, ships: [...namedShips(st), ...afterShips(st)].map(pirateRow) }) // (Q794: the after-the-base pair rides in the same key: an older build reads no key of this name and the main pirates key stays readable)
}
const ks = (a: unknown): number[] => (Array.isArray(a) ? [...new Set(a.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < NAMED_COUNT))].sort((x, y) => x - y) : [])
/** A saved book and its ships (`limit` = the world's half size); nothing / junk / another version = an empty book and no ships. A row that does not fit its ship (another layout, a position outside the world) is dropped alone: that ship is placed afresh unless it was sunk. */
export function decodeNamed(text: string | null | undefined, seed: number, limit: number, baseDestroyed = false): { book: NamedBook; ships: Pirate[] } {
  const none = { book: emptyNamedBook(), ships: [] as Pirate[] }
  if (!text) return none
  try {
    const o = JSON.parse(text) as { v?: unknown; seen?: unknown; taken?: unknown; paid?: unknown; ships?: unknown }
    if (!o || o.v !== 1) return none
    const taken = ks(o.taken), book: NamedBook = { seen: ks([...ks(o.seen), ...taken]), taken, paid: ks(o.paid).filter((k) => taken.includes(k)) }
    const ships: Pirate[] = []
    if (Array.isArray(o.ships)) for (const row of o.ships) {
      const id = Array.isArray(row) ? row[0] : undefined
      if (typeof id === 'number' && isAfterBand(id)) { // Q794: an after-the-base ship (a living one only while the base is down; a wreck always)
        const h = afterHaunt(seed, afterSlot(id)), p = h ? afterFromRow(row, h.leg, id, limit) : undefined
        if (p && (baseDestroyed || p.state === 'beaten') && !ships.some((q) => q.id === p.id)) ships.push(p)
        continue
      }
      const h = typeof id === 'number' ? namedHaunts(seed).find((x) => NAMED_BASE + x.k === id) : undefined
      const p = h ? namedFromRow(row, h.leg, h.k, limit) : undefined
      if (p && (!baseDestroyed || p.state === 'beaten') && !ships.some((q) => q.id === p.id)) ships.push(p) // (Q794: with the base down a living named ship is dropped, its wreck stays)
    }
    return { book, ships }
  } catch { return none }
}

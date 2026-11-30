// The animals (Q261): herds of cows and deer graze the pastures (src/sim/pastures.ts), prides of lions and groups of tigers hunt them and fight each other. Like the villagers (agents.ts, Q293, "the world is
// not clock-driven") every group is a simulated AGENT with a mode, a timer and its own xorshift32 state: nothing here reads the day clock. One agent per GROUP (the members are drawn as offsets round its centre).
//
// Herds: graze (eat the pasture's grass, which regrows slowly) -> when it is eaten down, walk to a richer pasture within the herd's range -> graze. A chasing cat close by, or a fast ship close by, sends the herd
// running (flee), then it regroups and chooses a pasture again. Every `birth` s a grazing herd below its maximum gains a member. Big cats: rest / roam about their home; when hungry (hunger rises with time) they
// stalk the nearest herd to `chaseFrom` m, chase it, and a kill within `killRange` m of the herd's centre costs the herd a member (the cats eat, hunger back to 0). A lion group and a tiger group within
// `fightRange` m of each other (neither eating, fleeing or in cooldown) fight for a few seconds; the weaker (member count x species weight, drawn by the rng) loses and flees; both then rest for a cooldown.
// Cats also flee a ship that comes close. Nothing is solid to the ship; animals steer round the static colliders (a short look-ahead) when the collider hash is given.
//
// Stepping: FIXED ticks of TUNING.animals.tick seconds on the counting clock `now` (main.ts passes `ghostClock()`; frozen time repeats it, so nothing moves); a clock that goes back only moves `lastT`; a gap longer than
// TUNING.agents.catchUpMax (an absence) is settled coarsely (`settle`: grass regrown, births, everybody back to grazing / resting) instead of stepped through. LAZY: groups within `simRange` m of the ship are stepped every
// tick; the others step once every `farEvery` ticks with that much more time, and only graze / move / roam (no hunts, no fights: nobody sees them). The pastures regrow everywhere. Saved as the optional `animals` part of the
// agents save (agents.ts; older saves decode without it and the animals start afresh). Pure: no engine, no DOM.
import { nearby, type ColliderHash } from './collision.ts'
import { stream, hashString } from './rng.ts'
import { heightAt } from './terrain.ts'
import { noteRelocation } from './relocations.ts'
import { TUNING } from './tuning.ts'
import { getPastures, greenWeight, newPastureState, regrowPastures, standable as standableOpen } from './pastures.ts'
import { isOpen } from './routes.ts'
import { marinaNear } from './marinas.ts'
/** Open grazeable ground that is not in a houseboat village (Q238; runtime only: the pastures and the seeded lists never asked). */
const standable = (seed: number, x: number, z: number): boolean => standableOpen(seed, x, z) && !marinaNear(seed, x, z, 10)

export type Species = 'cow' | 'deer' | 'lion' | 'tiger'
export type HerdMode = 'graze' | 'move' | 'flee' | 'regroup'
export type CatMode = 'rest' | 'roam' | 'stalk' | 'chase' | 'eat' | 'fight' | 'flee'
/** The modes in the order their index is saved (append new ones at the end). */
const HERD_MODES: readonly HerdMode[] = ['graze', 'move', 'flee', 'regroup']
const CAT_MODES: readonly CatMode[] = ['rest', 'roam', 'stalk', 'chase', 'eat', 'fight', 'flee']

export const ANIMAL_MODEL: Record<Species | 'fish', string> = { cow: 'animals/animal-cow', deer: 'animals/animal-deer', lion: 'animals/animal-lion', tiger: 'animals/animal-tiger', fish: 'animals/animal-fish' }
/** The animal glb files (the same list tools/copy-assets.mjs ships). */
export const ANIMAL_MODELS: readonly string[] = Object.values(ANIMAL_MODEL)

export interface Herd {
  id: number
  species: 'cow' | 'deer'
  /** The home pasture's centre: the herd grazes within TUNING.animals.homeRange m of it. */
  hx: number
  hz: number
  /** The pasture grazed now (or walked to). */
  pasture: number
  /** The centre of the herd and the way it faces (rad; direction (sin, cos), the models' rotY). */
  x: number
  z: number
  heading: number
  mode: HerdMode
  /** Seconds in the mode, and how long it lasts (flee, regroup). */
  t: number
  dur: number
  count: number
  /** Seconds since the last birth. */
  birth: number
  /** Where a move goes. */
  tx: number
  tz: number
  rng: number
}

export interface Cats {
  id: number
  species: 'lion' | 'tiger'
  hx: number
  hz: number
  x: number
  z: number
  heading: number
  mode: CatMode
  t: number
  dur: number
  /** 0..1, rises with time, 0 after a kill. */
  hunger: number
  /** The herd id being hunted (-1 none) and the cat group fought (-1 none). */
  target: number
  foe: number
  /** Seconds before this group can fight again. */
  cool: number
  /** True when this group loses its current fight. */
  lost: boolean
  count: number
  tx: number
  tz: number
  rng: number
}

export interface AnimalSim {
  v: 1
  herds: Herd[]
  cats: Cats[]
  /** The grass level of every pasture (src/sim/pastures.ts), 0..1. */
  grass: number[]
  /** The clock (s) the animals are simulated up to, the part of a tick not run yet, and the tick count (the far groups step on every `farEvery`-th). */
  lastT: number
  acc: number
  n: number
}

/** What the animals need of the world at a step. */
export interface AnimalCtx {
  seed: number
  ship: { x: number; z: number; speed: number }
  /** The static colliders the animals steer round; without it they ignore rocks. */
  hash?: ColliderHash
}

function next(a: { rng: number }): number {
  let x = a.rng >>> 0
  x = (x ^ (x << 13)) >>> 0
  x = (x ^ (x >>> 17)) >>> 0
  x = (x ^ (x << 5)) >>> 0
  a.rng = x === 0 ? 1 : x
  return a.rng / 4294967296
}
const between = (a: { rng: number }, lo: number, hi: number): number => lo + next(a) * (hi - lo)
const seedOf = (seed: number, name: string): number => hashString(`${seed}:${name}`) || 1
const angleOf = (dx: number, dz: number): number => Math.atan2(dx, dz)
const wrap = (a: number): number => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a }

// ---- making ----

const emptySim = (): AnimalSim => ({ v: 1, herds: [], cats: [], grass: [], lastT: 0, acc: 0, n: 0 })

/** A free standing place near (x, z) at `lo`..`hi` m: the first of a few tries that is open green / flat ground, else (x, z) itself. */
function nearSpot(seed: number, rng: () => number, x: number, z: number, lo: number, hi: number): [number, number] {
  for (let k = 0; k < 40; k++) {
    const a = rng() * Math.PI * 2, d = lo + rng() * (hi - lo), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d
    if (standable(seed, px, pz)) return [px, pz]
  }
  return [x, z]
}

/** The animals of a seed: herds start grazing at their home pasture, cats resting at home; nothing when the world has no pastures. */
export function newAnimals(seed: number): AnimalSim {
  const A = TUNING.animals, P = getPastures(seed), s = emptySim()
  if (!P.length) return s
  s.grass = newPastureState(P.length)
  const rng = stream(seed, 'animals:homes')
  const used = new Set<number>()
  const species: ('cow' | 'deer')[] = [...Array<'cow'>(A.cows).fill('cow'), ...Array<'deer'>(A.deer).fill('deer')]
  species.forEach((sp, id) => {
    const green = P.filter((p) => !used.has(p.index) && (sp !== 'cow' || greenWeight(seed, p.x, p.z) >= 0.3))
    const pool = green.length ? green : P.filter((p) => !used.has(p.index)).length ? P.filter((p) => !used.has(p.index)) : [...P]
    const p = pool[Math.floor(rng() * pool.length)]!
    used.add(p.index)
    const h: Herd = { id, species: sp, hx: p.x, hz: p.z, pasture: p.index, x: p.x, z: p.z, heading: rng() * Math.PI * 2, mode: 'graze', t: 0, dur: 0, count: 5 + Math.floor(rng() * 4), birth: rng() * A.birth, tx: p.x, tz: p.z, rng: seedOf(seed, `herd:${id}`) }
    s.herds.push(h)
  })
  const lions = A.lions, tigers = A.tigers
  const anchorOf = (k: number): Herd => s.herds[k % s.herds.length]!
  for (let i = 0; i < lions + tigers; i++) {
    const sp = i < lions ? 'lion' : 'tiger', k = sp === 'lion' ? i : i - lions
    const [hx, hz] = sp === 'tiger' && k === 0 && s.cats.length ? nearSpot(seed, rng, s.cats[0]!.hx, s.cats[0]!.hz, 40, 100) : (() => { const a = anchorOf(sp === 'lion' ? 2 * k : 2 * k + 1); return nearSpot(seed, rng, a.hx, a.hz, 80, 180) })()
    const c: Cats = { id: i, species: sp, hx, hz, x: hx, z: hz, heading: rng() * Math.PI * 2, mode: 'rest', t: 0, dur: 5 + rng() * 40, hunger: rng() * 0.4, target: -1, foe: -1, cool: 0, lost: false, count: sp === 'lion' ? 2 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 2), tx: hx, tz: hz, rng: seedOf(seed, `cats:${i}`) }
    s.cats.push(c)
  }
  // Q801 (Pavel 2026-11-29: "more herds of animals"): `moreCows` + `moreDeer` more herds, made AFTER the cats from their own stream and appended (ids after the first herds'), so every herd, pride and group above is exactly where it was before.
  const more = stream(seed, 'animals:homes:more'), extra: ('cow' | 'deer')[] = [...Array<'cow'>(A.moreCows).fill('cow'), ...Array<'deer'>(A.moreDeer).fill('deer')]
  extra.forEach((sp) => {
    const id = s.herds.length, free = P.filter((p) => !used.has(p.index)), green = free.filter((p) => sp !== 'cow' || greenWeight(seed, p.x, p.z) >= 0.3)
    const pool = green.length ? green : free.length ? free : [...P], p = pool[Math.floor(more() * pool.length)]!
    used.add(p.index)
    s.herds.push({ id, species: sp, hx: p.x, hz: p.z, pasture: p.index, x: p.x, z: p.z, heading: more() * Math.PI * 2, mode: 'graze', t: 0, dur: 0, count: 5 + Math.floor(more() * 4), birth: more() * A.birth, tx: p.x, tz: p.z, rng: seedOf(seed, `herd:${id}`) })
  })
  return s
}

/** Is a saved / held state shaped for this world (same pasture count, herd and group numbers)? Otherwise the animals start afresh. */
export function animalsValid(s: AnimalSim, seed: number): boolean {
  const A = TUNING.animals, P = getPastures(seed)
  return s.v === 1 && s.grass.length === P.length && s.herds.length === (P.length ? A.cows + A.deer + A.moreCows + A.moreDeer : 0) && s.cats.length === (P.length ? A.lions + A.tigers : 0)
}

// ---- moving ----

const solidAt = (hash: ColliderHash | undefined, x: number, z: number): boolean => {
  if (!hash) return false
  for (const c of nearby(hash, x, z, 1.5)) if (c.kind !== 'ship' && Math.hypot(c.x - x, c.z - z) < c.r + 1) return true
  return false
}
/** Moves `o` `speed * dt` m towards the angle `want`, turning at most 3 rad/s and steering round a collider 6 m ahead (it tries the headings 0, +-0.5 and +-1 rad off the wanted one; none free = no move). */
function advance(o: { x: number; z: number; heading: number }, want: number, speed: number, dt: number, hash: ColliderHash | undefined): void {
  let go = want
  if (hash) {
    go = Number.NaN
    for (const d of [0, 0.5, -0.5, 1, -1]) { const a = want + d; if (!solidAt(hash, o.x + Math.sin(a) * 6, o.z + Math.cos(a) * 6)) { go = a; break } }
    if (Number.isNaN(go)) return
  }
  const turn = Math.max(-3 * dt, Math.min(3 * dt, wrap(go - o.heading)))
  o.heading = wrap(o.heading + turn)
  if (Math.abs(wrap(go - o.heading)) < 1.2) { o.x += Math.sin(o.heading) * speed * dt; o.z += Math.cos(o.heading) * speed * dt }
}

// ---- herds ----

function startFlee(h: Herd, fromX: number, fromZ: number): void {
  const A = TUNING.animals
  h.mode = 'flee'; h.t = 0; h.dur = A.fleeTime
  h.tx = h.x + (h.x - fromX); h.tz = h.z + (h.z - fromZ)
  if (Math.hypot(h.tx - h.x, h.tz - h.z) < 1) { h.tx = h.x + Math.sin(h.heading); h.tz = h.z + Math.cos(h.heading) }
}

/** The pasture a herd goes to next: rich ones (> want) within its home range, other than the one it is on, drawn with its own rng weighted by 1 / (1 + distance / 60); undefined when there is none. */
function choosePasture(h: Herd, s: AnimalSim, seed: number): number | undefined {
  const A = TUNING.animals, P = getPastures(seed)
  const c: { i: number; w: number }[] = []
  for (const p of P) {
    if (p.index === h.pasture || (s.grass[p.index] ?? 0) <= A.want || Math.hypot(p.x - h.hx, p.z - h.hz) > A.homeRange) continue
    c.push({ i: p.index, w: 1 / (1 + Math.hypot(p.x - h.x, p.z - h.z) / 60) })
  }
  if (!c.length) return undefined
  let r = next(h) * c.reduce((a, b) => a + b.w, 0)
  for (const k of c) { r -= k.w; if (r <= 0) return k.i }
  return c[c.length - 1]!.i
}

function herdTick(h: Herd, s: AnimalSim, ctx: AnimalCtx, dt: number, far: boolean): void {
  const A = TUNING.animals, P = getPastures(ctx.seed)
  h.t += dt
  h.birth += dt
  if (h.birth >= A.birth) { h.birth = 0; if (h.count < A.herdMax && (h.mode === 'graze' || h.mode === 'move')) h.count++ }
  if (!far && h.mode !== 'flee') {
    let from: { x: number; z: number } | undefined
    for (const c of s.cats) if (c.mode === 'chase' && Math.hypot(c.x - h.x, c.z - h.z) < A.alert) { from = c; break }
    if (!from && ctx.ship.speed > A.shipSpeed && Math.hypot(ctx.ship.x - h.x, ctx.ship.z - h.z) < A.shipAlert) from = ctx.ship
    if (from) startFlee(h, from.x, from.z)
  }
  const goto = (tx: number, tz: number, speed: number): void => advance(h, angleOf(tx - h.x, tz - h.z), speed, dt, ctx.hash)
  switch (h.mode) {
    case 'flee':
      goto(h.tx, h.tz, A.run[h.species])
      if (h.t >= h.dur) { h.mode = 'regroup'; h.t = 0; h.dur = A.regroupTime }
      break
    case 'regroup':
      if (h.t >= h.dur) {
        const p = choosePasture(h, s, ctx.seed)
        const here = P[h.pasture]
        if (here && (s.grass[h.pasture] ?? 0) > A.leave && Math.hypot(here.x - h.x, here.z - h.z) < 40) { h.tx = here.x; h.tz = here.z; h.mode = 'move'; h.t = 0 } // back to its own pasture if it still has grass
        else if (p !== undefined) { h.pasture = p; h.tx = P[p]!.x; h.tz = P[p]!.z; h.mode = 'move'; h.t = 0 }
        else { h.mode = 'graze'; h.t = 0 }
      }
      break
    case 'graze': {
      const g = s.grass[h.pasture]
      if (g === undefined) { h.mode = 'regroup'; h.t = 0; h.dur = 0; break }
      s.grass[h.pasture] = Math.max(0, g - A.eatRate * h.count * dt)
      if (s.grass[h.pasture]! < A.leave) {
        const p = choosePasture(h, s, ctx.seed)
        if (p !== undefined) { h.pasture = p; h.tx = P[p]!.x; h.tz = P[p]!.z; h.mode = 'move'; h.t = 0 }
      }
      break
    }
    case 'move':
      goto(h.tx, h.tz, A.walk[h.species])
      if (Math.hypot(h.tx - h.x, h.tz - h.z) < 3) { h.mode = 'graze'; h.t = 0 }
      else if (h.t > 600) { h.mode = 'graze'; h.t = 0 } // stuck behind something: graze where it is
      break
  }
}

// ---- cats ----

const strengthOf = (c: Cats): number => c.count * (c.species === 'tiger' ? 1.4 : 1)
const restFor = (c: Cats, lo: number, hi: number): void => { c.mode = 'rest'; c.t = 0; c.dur = between(c, lo, hi); c.target = -1; c.foe = -1 }
function startCatFlee(c: Cats, fromX: number, fromZ: number, dur: number): void {
  c.mode = 'flee'; c.t = 0; c.dur = dur; c.target = -1; c.foe = -1
  c.tx = c.x + (c.x - fromX); c.tz = c.z + (c.z - fromZ)
  if (Math.hypot(c.tx - c.x, c.tz - c.z) < 1) { c.tx = c.x + Math.sin(c.heading); c.tz = c.z + Math.cos(c.heading) }
}

function catTick(c: Cats, s: AnimalSim, ctx: AnimalCtx, dt: number, far: boolean): void {
  const A = TUNING.animals
  c.t += dt
  if (c.mode !== 'eat') c.hunger = Math.min(1, c.hunger + dt / A.hungerTime)
  c.cool = Math.max(0, c.cool - dt)
  const go = (tx: number, tz: number, speed: number): void => advance(c, angleOf(tx - c.x, tz - c.z), speed, dt, ctx.hash)
  const sp = A.run[c.species]
  if (!far && c.mode !== 'flee' && Math.hypot(ctx.ship.x - c.x, ctx.ship.z - c.z) < A.catShip) { startCatFlee(c, ctx.ship.x, ctx.ship.z, 6); return }
  switch (c.mode) {
    case 'rest':
      if (c.t < c.dur) break
      if (!far && c.hunger > A.hungry) {
        let best: Herd | undefined, bd = A.huntRange
        for (const h of s.herds) { const d = Math.hypot(h.x - c.x, h.z - c.z); if (h.count > 1 && d < bd) { best = h; bd = d } }
        if (best) { c.mode = 'stalk'; c.t = 0; c.target = best.id; break }
      }
      for (let k = 0; k < 8; k++) { // somewhere new near home
        const a = next(c) * Math.PI * 2, d = 15 + next(c) * 55, px = c.hx + Math.sin(a) * d, pz = c.hz + Math.cos(a) * d
        if (standable(ctx.seed, px, pz)) { c.tx = px; c.tz = pz; c.mode = 'roam'; c.t = 0; break }
      }
      if (c.mode === 'rest') { c.t = 0; c.dur = between(c, 10, 30) }
      break
    case 'roam':
      go(c.tx, c.tz, A.walk[c.species])
      if (Math.hypot(c.tx - c.x, c.tz - c.z) < 2 || c.t > 60) restFor(c, 20, 60)
      break
    case 'stalk': {
      const h = s.herds[c.target]
      if (!h || h.count <= 1 || far || c.t > 120) { restFor(c, 15, 25); break }
      const d = Math.hypot(h.x - c.x, h.z - c.z)
      if (d <= A.chaseFrom) { c.mode = 'chase'; c.t = 0; break }
      go(h.x, h.z, A.stalkSpeed)
      break
    }
    case 'chase': {
      const h = s.herds[c.target]
      if (!h || h.count <= 1 || far) { restFor(c, 15, 25); break }
      go(h.x, h.z, sp)
      if (Math.hypot(h.x - c.x, h.z - c.z) <= A.killRange) { // a kill
        h.count--
        startFlee(h, c.x, c.z)
        c.mode = 'eat'; c.t = 0; c.dur = A.eatTime; c.hunger = 0; c.target = -1
      } else if (c.t >= A.chaseMax) { restFor(c, 15, 25); c.hunger = Math.max(0, c.hunger - 0.05) } // the herd got away
      break
    }
    case 'eat':
      if (c.t >= c.dur) restFor(c, 40, 90)
      break
    case 'flee':
      go(c.tx, c.tz, sp)
      if (c.t >= c.dur) restFor(c, 20, 40)
      break
    case 'fight': {
      const f = s.cats[c.foe]
      if (!f) { restFor(c, 10, 20); break }
      const d = Math.hypot(f.x - c.x, f.z - c.z)
      if (d > 9) advance(c, angleOf(f.x - c.x, f.z - c.z), 3, dt, ctx.hash)
      else c.heading = angleOf(f.x - c.x, f.z - c.z)
      if (c.t >= c.dur) {
        c.cool = A.fightCool
        if (c.lost) { startCatFlee(c, f.x, f.z, A.loserFlee); c.lost = false } else restFor(c, 15, 30)
      }
      break
    }
  }
}

/** Starts a fight between lion group `a` and tiger group `b` (both idle enough): shared duration, the loser drawn by `a`'s rng weighted by strength (the stronger side is less likely to lose). */
function startFight(a: Cats, b: Cats): void {
  const A = TUNING.animals, dur = between(a, A.fightTime[0], A.fightTime[1])
  const sa = strengthOf(a), sb = strengthOf(b), aLoses = next(a) < sb / (sa + sb)
  for (const [c, f, lost] of [[a, b, aLoses], [b, a, !aLoses]] as const) { c.mode = 'fight'; c.t = 0; c.dur = dur; c.foe = f.id; c.target = -1; c.lost = lost; c.heading = angleOf(f.x - c.x, f.z - c.z) }
}
const canFight = (c: Cats): boolean => (c.mode === 'rest' || c.mode === 'roam') && c.cool <= 0

function tick(s: AnimalSim, ctx: AnimalCtx, dt: number): void {
  const A = TUNING.animals
  s.n++
  regrowPastures(s.grass, dt)
  const near = (o: { x: number; z: number }): boolean => Math.hypot(o.x - ctx.ship.x, o.z - ctx.ship.z) <= A.simRange
  for (const h of s.herds) { if (near(h)) herdTick(h, s, ctx, dt, false); else if (s.n % A.farEvery === 0) herdTick(h, s, ctx, dt * A.farEvery, true) }
  for (const c of s.cats) { if (near(c)) catTick(c, s, ctx, dt, false); else if (s.n % A.farEvery === 0) catTick(c, s, ctx, dt * A.farEvery, true) }
  for (const a of s.cats) { // fights: lion groups against tiger groups, both near the ship
    if (a.species !== 'lion' || !canFight(a) || !near(a)) continue
    for (const b of s.cats) if (b.species === 'tiger' && canFight(b) && near(b) && Math.hypot(a.x - b.x, a.z - b.z) < A.fightRange) { startFight(a, b); break }
  }
}

/** Advances the animals to the clock `now` (see the header). */
export function stepAnimals(s: AnimalSim, ctx: AnimalCtx, now: number): AnimalSim {
  const A = TUNING.animals
  if (s.n === 0 && s.lastT === 0) s.lastT = now // never stepped (a new world, a scene): its history starts now, there is no absence to settle
  if (now - s.lastT > TUNING.agents.catchUpMax) { settle(s, ctx.seed, now - s.lastT); s.lastT = now; s.acc = 0; return s }
  if (now < s.lastT) { s.lastT = now; s.acc = 0; return s } // scrubbed back: no rewind
  s.acc += now - s.lastT
  s.lastT = now
  while (s.acc >= A.tick - 1e-9) { s.acc -= A.tick; tick(s, ctx, A.tick) }
  if (s.acc < 0) s.acc = 0
  return s
}

/** An absence of `gap` seconds (more than catchUpMax): the grass regrows, the herds gain the births they missed and go back to grazing their own pasture, the cats rest at home a little hungrier. Deterministic. */
export function settle(s: AnimalSim, seed: number, gap: number): void {
  const A = TUNING.animals, P = getPastures(seed)
  regrowPastures(s.grass, gap)
  for (const h of s.herds) {
    h.count = Math.min(A.herdMax, h.count + Math.floor(gap / A.birth))
    const p = P[h.pasture]
    if (p) { h.x = p.x; h.z = p.z }
    noteRelocation(h)
    h.mode = 'graze'; h.t = 0; h.dur = 0
  }
  for (const c of s.cats) { noteRelocation(c); c.x = c.hx; c.z = c.hz; c.hunger = Math.min(1, c.hunger + gap / A.hungerTime); c.cool = 0; restFor(c, 5, 30); c.lost = false }
}

// ---- drawing ----

export interface AnimalPose { key: string; species: Species; model: string; x: number; y: number; z: number; rotY: number; clip: { name: string; loop: boolean }; scale: number }

/** A repeatable value 0..1 from a group id, a member number and a channel. */
function unit(id: number, i: number, k: number): number {
  let x = (Math.imul(id + 1, 374761393) ^ Math.imul(i + 1, 668265263) ^ Math.imul(k + 1, 2147483647)) >>> 0
  x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0
  x = Math.imul(x ^ (x >>> 13), 3266489917) >>> 0
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}
/** Member `i`'s place in its group's frame (m: x to the right, z ahead): a loose cluster, 2.5 m spacing. */
export function memberOffset(id: number, i: number, salt = 0): [number, number] {
  const a = i * 2.399963 + unit(id, i, 1 + salt) * 0.8, r = i === 0 ? 0 : 2.5 * Math.sqrt(i) * (0.85 + unit(id, i, 2 + salt) * 0.3)
  return [Math.cos(a) * r, Math.sin(a) * r]
}
const place = (cx: number, cz: number, heading: number, ox: number, oz: number): [number, number] => [cx + Math.cos(heading) * ox + Math.sin(heading) * oz, cz - Math.sin(heading) * ox + Math.cos(heading) * oz]
const clip = (name: string): { name: string; loop: boolean } => ({ name, loop: true })

/** The speed (m/s) a herd or cat group moves at in its mode now (for the lead extrapolation and the walk / run clips). */
const herdSpeed = (h: Herd): number => (h.mode === 'move' ? TUNING.animals.walk[h.species] : h.mode === 'flee' ? TUNING.animals.run[h.species] : 0)
const catSpeed = (c: Cats): number => (c.mode === 'roam' ? TUNING.animals.walk[c.species] : c.mode === 'stalk' ? TUNING.animals.stalkSpeed : c.mode === 'chase' || c.mode === 'flee' ? TUNING.animals.run[c.species] : 0)

/**
 * Every member of every group as a pose (the groups within `within.r` m of (within.x, within.z) only, when given: the rest are not drawn). `lead` seconds (the part of a tick not run yet, `AnimalSim.acc`) are moved
 * in advance so the motion is smooth between the 0.5 s ticks. Pure.
 */
export function animalPoses(s: AnimalSim, seed: number, lead = 0, within?: { x: number; z: number; r: number }): AnimalPose[] {
  const A = TUNING.animals, out: AnimalPose[] = []
  const ok = (x: number, z: number): boolean => !within || Math.hypot(x - within.x, z - within.z) <= within.r + 30
  for (const h of s.herds) {
    const v = herdSpeed(h) * Math.max(0, lead), cx = h.x + Math.sin(h.heading) * v, cz = h.z + Math.cos(h.heading) * v
    if (!ok(cx, cz)) continue
    for (let i = 0; i < h.count; i++) {
      const [ox, oz] = memberOffset(h.id, i)
      const wob = 0.5 * Math.sin(h.t * 0.3 + i * 1.7)
      const [x, z] = place(cx, cz, h.heading, ox + wob, oz + 0.4 * Math.cos(h.t * 0.25 + i))
      const moving = h.mode === 'move' || h.mode === 'flee'
      const rotY = moving ? h.heading + (unit(h.id, i, 3) - 0.5) * 0.2 : h.heading + (unit(h.id, i, 4) - 0.5) * 2.2
      const eating = h.mode === 'graze' && ((h.t * 0.2 + unit(h.id, i, 5) * 3) % 1) < 0.7
      out.push({ key: `h${h.id}:${i}`, species: h.species, model: ANIMAL_MODEL[h.species], x, y: heightAt(seed, x, z), z, rotY, clip: clip(h.mode === 'flee' ? 'run' : h.mode === 'move' ? 'walk' : eating ? 'eat' : 'idle'), scale: A.scale[h.species] })
    }
  }
  for (const c of s.cats) {
    const v = catSpeed(c) * Math.max(0, lead), cx = c.x + Math.sin(c.heading) * v, cz = c.z + Math.cos(c.heading) * v
    if (!ok(cx, cz)) continue
    for (let i = 0; i < c.count; i++) {
      const [ox, oz] = memberOffset(c.id + 100, i, 7)
      let lunge = 0, name = 'idle'
      switch (c.mode) {
        case 'roam': case 'stalk': name = 'walk'; break
        case 'chase': case 'flee': name = 'run'; break
        case 'eat': name = 'eat'; break
        case 'fight': { const ph = (c.t * 0.6 + i * 0.37) % 1; name = ph < 0.5 ? 'gesture-negative' : 'dance'; lunge = Math.max(0, Math.sin(c.t * 3 + i * 1.3)) * 1.2; break }
      }
      const [x, z] = place(cx, cz, c.heading, ox, oz + lunge)
      out.push({ key: `c${c.id}:${i}`, species: c.species, model: ANIMAL_MODEL[c.species], x, y: heightAt(seed, x, z), z, rotY: c.heading + (unit(c.id + 100, i, 3) - 0.5) * 0.2, clip: clip(name), scale: A.scale[c.species] })
    }
  }
  return out
}

/** The groups as dots for the minimap: herds (kind 'herd') and cat groups (kind 'cat'), by position. */
export function animalMarks(s: AnimalSim): { kind: 'herd' | 'cat'; x: number; z: number }[] {
  return [...s.herds.map((h) => ({ kind: 'herd' as const, x: h.x, z: h.z })), ...s.cats.map((c) => ({ kind: 'cat' as const, x: c.x, z: c.z }))]
}

/** Numbers for the debug line: `animals herds 5 (cows 31 deer 14) cats 4 (hunting 1, fighting 0)`. */
export function animalStats(s: AnimalSim): { herds: number; cows: number; deer: number; cats: number; hunting: number; fighting: number } {
  const cows = s.herds.filter((h) => h.species === 'cow').reduce((a, h) => a + h.count, 0), deer = s.herds.filter((h) => h.species === 'deer').reduce((a, h) => a + h.count, 0)
  return { herds: s.herds.length, cows, deer, cats: s.cats.length, hunting: s.cats.filter((c) => c.mode === 'stalk' || c.mode === 'chase').length, fighting: s.cats.filter((c) => c.mode === 'fight').length }
}

// ---- saving ----

const r3 = (x: number): number => Math.round(x * 1000) / 1000
const r4 = (x: number): number => Math.round(x * 10000) / 10000

export function encodeAnimals(s: AnimalSim): unknown {
  return {
    v: 1, lastT: r3(s.lastT), acc: r4(s.acc), n: s.n, grass: s.grass.map(r3),
    herds: s.herds.map((h) => [h.id, h.species === 'cow' ? 0 : 1, r3(h.hx), r3(h.hz), h.pasture, r3(h.x), r3(h.z), r4(h.heading), HERD_MODES.indexOf(h.mode), r3(h.t), r3(h.dur), h.count, r3(h.birth), r3(h.tx), r3(h.tz), h.rng]),
    cats: s.cats.map((c) => [c.id, c.species === 'lion' ? 0 : 1, r3(c.hx), r3(c.hz), r3(c.x), r3(c.z), r4(c.heading), CAT_MODES.indexOf(c.mode), r3(c.t), r3(c.dur), r4(c.hunger), c.target, c.foe, r3(c.cool), c.lost ? 1 : 0, c.count, r3(c.tx), r3(c.tz), c.rng]),
  }
}

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const nums = (row: unknown, n: number): row is number[] => Array.isArray(row) && row.length === n && row.every(num)

/** The saved animals, or undefined for nothing / anything out of shape (they then start afresh; the rest of the agents save is not affected). */
export function decodeAnimals(raw: unknown): AnimalSim | undefined {
  try {
    const d = raw as { v?: unknown; lastT?: unknown; acc?: unknown; n?: unknown; grass?: unknown; herds?: unknown; cats?: unknown } | undefined
    if (!d || d.v !== 1 || !num(d.lastT) || !num(d.acc) || d.acc < 0 || !num(d.n) || !Array.isArray(d.grass) || !Array.isArray(d.herds) || !Array.isArray(d.cats)) return undefined
    if (!d.grass.every((g) => num(g) && g >= 0 && g <= 1)) return undefined
    const herds: Herd[] = []
    for (const row of d.herds as unknown[]) {
      if (!nums(row, 16)) return undefined
      const [id, sp, hx, hz, pasture, x, z, heading, mi, t, dur, count, birth, tx, tz, rng] = row
      if (!HERD_MODES[mi!] || (sp !== 0 && sp !== 1) || count! < 0 || count! > 100 || rng! <= 0 || rng! > 4294967295 || pasture! < 0 || pasture! >= d.grass.length) return undefined
      herds.push({ id: id!, species: sp === 0 ? 'cow' : 'deer', hx: hx!, hz: hz!, pasture: pasture!, x: x!, z: z!, heading: heading!, mode: HERD_MODES[mi!]!, t: t!, dur: dur!, count: count!, birth: birth!, tx: tx!, tz: tz!, rng: rng! })
    }
    const cats: Cats[] = []
    for (const row of d.cats as unknown[]) {
      if (!nums(row, 19)) return undefined
      const [id, sp, hx, hz, x, z, heading, mi, t, dur, hunger, target, foe, cool, lost, count, tx, tz, rng] = row
      if (!CAT_MODES[mi!] || (sp !== 0 && sp !== 1) || hunger! < 0 || hunger! > 1 || count! < 0 || count! > 100 || rng! <= 0 || rng! > 4294967295) return undefined
      cats.push({ id: id!, species: sp === 0 ? 'lion' : 'tiger', hx: hx!, hz: hz!, x: x!, z: z!, heading: heading!, mode: CAT_MODES[mi!]!, t: t!, dur: dur!, hunger: hunger!, target: target!, foe: foe!, cool: cool!, lost: lost === 1, count: count!, tx: tx!, tz: tz!, rng: rng! })
    }
    return { v: 1, herds, cats, grass: d.grass as number[], lastT: d.lastT, acc: d.acc, n: d.n }
  } catch {
    return undefined
  }
}

// ---- scenes ----

export type AnimalSceneKind = 'herd' | 'hunt' | 'fight' | 'herdMore'
export interface AnimalScene { sim: AnimalSim; ship: { x: number; z: number; heading: number } }

/** A free spot `d` m from (x, z) for the ship: the first of 16 directions (starting at `from`) on open water that is at least 40 m from every `avoid` point, with the ship's heading facing (x, z) (the ship's heading convention: forward = (-sin, -cos)). */
function viewFrom(seed: number, x: number, z: number, d: number, from = 0, avoid: readonly { x: number; z: number }[] = []): { x: number; z: number; heading: number } {
  let best: [number, number] | undefined
  for (let k = 0; k < 16 && !best; k++) {
    const a = from + k * Math.PI / 8, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d
    if (isOpen(seed, px, pz) && !marinaNear(seed, px, pz, 10) && avoid.every((o) => Math.hypot(o.x - px, o.z - pz) >= 40)) best = [px, pz]
  }
  const [px, pz] = best ?? [x + Math.sin(from) * d, z + Math.cos(from) * d]
  return { x: px, z: pz, heading: Math.atan2(-(x - px), -(z - pz)) }
}

/**
 * The state a scene forces (held in memory, never saved): `herd` = cow herd 0 grazing a half eaten pasture, 50 m ahead, the cats resting far; `hunt` = a hungry lion pride 120 m from the first deer herd, ready to hunt, the ship 70 m
 * to the side; `fight` = a lion pride and a tiger group 40 m apart walking towards each other (cooldowns 0), the ship 60 m off. Undefined when the world has no animals.
 */
export function sceneAnimals(seed: number, kind: AnimalSceneKind): AnimalScene | undefined {
  const s = newAnimals(seed), A0 = TUNING.animals
  if (!s.herds.length) return undefined
  const P = getPastures(seed)
  s.cats.forEach((c) => { c.mode = 'rest'; c.t = 0; c.dur = 1e9; c.hunger = 0; c.cool = 0 })
  const setAt = (o: { x: number; z: number }, x: number, z: number): void => { o.x = x; o.z = z }
  if (kind === 'herd') {
    const h = s.herds[0]!
    s.grass[h.pasture] = 0.45
    s.cats.forEach((c) => { setAt(c, c.hx + 3000, c.hz); c.cool = 1e9 })
    return { sim: s, ship: viewFrom(seed, h.x, h.z, 50, 0, [h]) }
  }
  if (kind === 'herdMore') { // (Q801: the first herd added after the cats: it grazes a half eaten pasture 50 m ahead, the cats far away)
    const h = s.herds[A0.cows + A0.deer] ?? s.herds[s.herds.length - 1]!
    s.grass[h.pasture] = 0.45
    s.cats.forEach((c) => { setAt(c, c.hx + 3000, c.hz); c.cool = 1e9 })
    return { sim: s, ship: viewFrom(seed, h.x, h.z, 50, 0, [h]) }
  }
  const lion = s.cats.find((c) => c.species === 'lion')!
  if (kind === 'hunt') {
    const h = s.herds.find((q) => q.species === 'deer') ?? s.herds[0]!
    const p = (() => { for (let k = 0; k < 16; k++) { const a = 1 + k * Math.PI / 8, px = h.x + Math.sin(a) * 120, pz = h.z + Math.cos(a) * 120; if (standable(seed, px, pz)) return { x: px, z: pz } } return { x: h.x + 120, z: h.z } })()
    setAt(lion, p.x, p.z); lion.hunger = 0.9; lion.mode = 'rest'; lion.dur = 0; lion.count = 3
    lion.heading = angleOf(h.x - lion.x, h.z - lion.z)
    s.cats.forEach((c) => { if (c !== lion) { setAt(c, c.hx + 3000, c.hz); c.cool = 1e9 } })
    h.count = 8
    const mid = { x: (h.x + lion.x) / 2, z: (h.z + lion.z) / 2 }
    const v = viewFrom(seed, mid.x, mid.z, 70, angleOf(h.x - lion.x, h.z - lion.z) + Math.PI / 2, [h, lion])
    return { sim: s, ship: v }
  }
  const tiger = s.cats.find((c) => c.species === 'tiger')!
  const cx = P[s.herds[0]!.pasture]!.x, cz = P[s.herds[0]!.pasture]!.z
  const a = viewFrom(seed, cx, cz, 100, 2), b = viewFrom(seed, a.x, a.z, 40, 0.5)
  setAt(lion, a.x, a.z); setAt(tiger, b.x, b.z)
  lion.count = 3; tiger.count = 2
  for (const [c, o] of [[lion, tiger], [tiger, lion]] as const) { c.mode = 'roam'; c.t = 0; c.dur = 0; c.tx = o.x; c.tz = o.z; c.heading = angleOf(o.x - c.x, o.z - c.z); c.cool = 0 }
  s.cats.forEach((c) => { if (c !== lion && c !== tiger) { setAt(c, c.hx + 3000, c.hz); c.cool = 1e9 } })
  s.herds.forEach((h) => { h.x += 3000; h.hx += 3000 })
  return { sim: s, ship: viewFrom(seed, (a.x + b.x) / 2, (a.z + b.z) / 2, 60, 1.5, [a, b]) }
}

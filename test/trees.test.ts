import { afterEach, describe, expect, it } from 'vitest'
import { buildHash, resolveShip, type Collider } from '../src/sim/collision.ts'
import { layoutTile, newPropStream, STUMP_MODEL, updatePropStream } from '../src/sim/props.ts'
import { forward, newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { layered } from '../src/sim/collision.ts'
import { smoothFov, fovForSpeed } from '../src/sim/fov.ts'
import { runScene, sceneByName, sceneStart, sceneWind, sceneWorld, scenePropStream } from '../src/sim/testScenes.ts'
import { setPads, setTerrainOverride } from '../src/sim/terrain.ts'
import { decodeFelled, encodeFelled, fell, felledKey, isNightfall, nightfall, regrow, treeKey, type Felled } from '../src/sim/trees.ts'
import { crunchPulse } from '../src/input/shipHaptics.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { getForests } from '../src/sim/forests.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'

afterEach(() => { setPads([]); setTerrainOverride(undefined) })

/** A ship at the origin heading -z (forward = (0,-1)) at `speed`, with one collider dead ahead and overlapping the bow circle. */
const setup = (speed: number, kind: Collider['kind']) => {
  const s = newShip(0, 0, 0)
  const [fx, fz] = forward(s.heading)
  s.vx = fx * speed
  s.vz = fz * speed
  const c: Collider = { x: 0, z: -TUNING.collision.hullSpacing - 2, r: 0.55, kind }
  return { s, c, h: buildHash([c]) }
}

describe('breakable palms: collision', () => {
  it('a palm hit at breakSpeed or more is torn down: no push-out, no impact, listed in broken, a share of the speed lost', () => {
    const { s, c, h } = setup(TUNING.trees.breakSpeed + 2, 'palm')
    const before = Math.hypot(s.vx, s.vz)
    const z0 = s.z
    expect(resolveShip(h, s)).toBe(0)
    expect(s.broken).toEqual([c])
    expect(s.z).toBe(z0)
    expect(Math.hypot(s.vx, s.vz)).toBeCloseTo(before, 6) // not in this tick: the loss is spread (stepShip sheds it)
    expect(s.shed).toBeCloseTo(before * TUNING.trees.slowdown, 6)
  })
  it('two palms in one tick both fall and both costs are owed; a palm just above breakSpeed still breaks after the first palm slowed the ship', () => {
    const speed = TUNING.trees.breakSpeed + 0.1
    const s = newShip(0, 0, 0)
    const [fx, fz] = forward(s.heading)
    s.vx = fx * speed
    s.vz = fz * speed
    const bow: Collider = { x: 0, z: -TUNING.collision.hullSpacing - 2, r: 0.55, kind: 'palm' }
    const stern: Collider = { x: 0, z: TUNING.collision.hullSpacing + 2, r: 0.55, kind: 'palm' }
    resolveShip(buildHash([bow, stern]), s)
    expect(s.broken).toHaveLength(2)
    expect(s.shed).toBeCloseTo(2 * speed * TUNING.trees.slowdown, 6)
    // later ticks: the speed has been shed below breakSpeed, but a palm still overlapping breaks (the pending loss counts)
    const t = newShip(0, 0, 0)
    t.vx = fx * speed
    t.vz = fz * speed
    const first: Collider = { x: 0, z: -TUNING.collision.hullSpacing - 2, r: 0.55, kind: 'palm' }
    resolveShip(buildHash([first]), t)
    t.vx *= 0.9
    t.vz *= 0.9
    expect(Math.hypot(t.vx, t.vz)).toBeLessThan(TUNING.trees.breakSpeed)
    const second: Collider = { x: 0.3, z: -TUNING.collision.hullSpacing - 2, r: 0.55, kind: 'palm' }
    const z0 = t.z
    expect(resolveShip(buildHash([second]), t)).toBe(0)
    expect(t.broken).toEqual([second])
    expect(t.z).toBe(z0)
  })
  it('stepShip sheds the owed speed gradually: no tick drops the speed by more than a small share, and the total is the owed amount', () => {
    const s = newShip(0, 0, 0)
    const [fx, fz] = forward(s.heading)
    s.vx = fx * 20
    s.vz = fz * 20
    s.shed = 20 * TUNING.trees.slowdown
    const w = { dx: 0, dz: 0, speed: 0 }
    const input = { steer: 0, gearDelta: 0, brake: 0, throttle: 0.7143 } // holds about 20 m/s: the engine just balances
    const speeds = [Math.hypot(s.vx, s.vz)]
    for (let i = 0; i < 240; i++) { stepShip(s, input, w, 1, 1 / 60); speeds.push(Math.hypot(s.vx, s.vz)) }
    expect(s.shed).toBe(0)
    for (let i = 1; i < speeds.length; i++) expect(speeds[i - 1]! - speeds[i]!, `tick ${i}`).toBeLessThan(0.25)
  })
  it('below breakSpeed a palm blocks like before', () => {
    const { s, h } = setup(TUNING.trees.breakSpeed - 1, 'palm')
    expect(resolveShip(h, s)).toBeGreaterThan(0)
    expect(s.broken).toEqual([])
    expect(s.z).toBeGreaterThan(0) // pushed back
  })
  it('a rock always blocks, however fast', () => {
    const { s, h } = setup(30, 'rock')
    expect(resolveShip(h, s)).toBeGreaterThan(0)
    expect(s.broken).toEqual([])
  })
  it('broken is reset every tick', () => {
    const { s, h } = setup(10, 'palm')
    resolveShip(h, s)
    expect(s.broken!.length).toBe(1)
    s.z = 100
    resolveShip(h, s)
    expect(s.broken).toEqual([])
  })
})

describe('breakable palms: felling and regrowing', () => {
  const palmTile = () => {
    const centres = getWorld(1).villages.map((v) => v.village)
    for (let tx = -3; tx < 3; tx++) for (let tz = -3; tz < 3; tz++) if (layoutTile(1, tx, tz, centres).colliders.some((c) => c.kind === 'palm')) return { tx, tz, centres }
    throw new Error('no palm tile')
  }
  const built = () => {
    const { tx, tz, centres } = palmTile()
    const T = TUNING.props.tile
    const st = newPropStream(1, centres)
    const x = (tx + 0.5) * T, z = (tz + 0.5) * T
    updatePropStream(st, x, z, Infinity)
    const tile = st.tiles.get(`${tx},${tz}`)!
    const c = tile.colliders.find((k) => k.kind === 'palm')!
    return { st, tile, c, x, z, tx, tz, centres }
  }
  it('fell removes the collider and the prop, starts the regrow clock; rebuilding the tile leaves the palm down', () => {
    const { st, tile, c, x, z, tx, tz, centres } = built()
    const n = tile.colliders.length, total = st.hash.all.length, props = tile.props.length
    const felled: Felled = new Map()
    const out = fell(st, felled, [c])
    expect(out).toHaveLength(1)
    expect(out[0]!.x).toBe(c.x)
    expect(tile.colliders).toHaveLength(n - 1)
    expect(tile.props).toHaveLength(props - 1)
    expect(st.hash.all).toHaveLength(total - 1)
    expect(felled.get(treeKey(c))).toBe(TUNING.trees.regrowTime)
    const st2 = newPropStream(1, centres)
    updatePropStream(st2, x, z, Infinity, felled)
    const t2 = st2.tiles.get(`${tx},${tz}`)!
    expect(t2.colliders).toHaveLength(n - 1)
    expect(t2.props).toHaveLength(props - 1)
    expect(t2.colliders.some((k) => treeKey(k) === treeKey(c))).toBe(false)
    const st3 = newPropStream(1, centres)
    updatePropStream(st3, x, z, Infinity)
    expect(st3.tiles.get(`${tx},${tz}`)!.props).toHaveLength(props)
  })
  it('Q272: every tree has a hidden stump at its foot; felling reveals it, a rebuilt tile keeps it, regrowing hides it again', () => {
    const { st, tile, c, x, z, tx, tz, centres } = built()
    const tree = tile.solidProps[tile.colliders.indexOf(c)]!
    const stump = tile.stumps.get(tree)!
    expect(stump.model).toBe(STUMP_MODEL)
    expect(stump.hidden).toBe(true)
    expect(tile.props).not.toContain(stump)
    expect(Math.hypot(stump.x - c.x, stump.z - c.z)).toBeLessThan(1e-9)
    tile.colliders.forEach((k, i) => { if (k.kind === 'palm') expect(tile.stumps.has(tile.solidProps[i]!)).toBe(true) }) // every tree has one
    expect(tile.stumps.size).toBe(tile.colliders.filter((k) => k.kind === 'palm').length)
    const felled: Felled = new Map()
    const out = fell(st, felled, [c])
    expect(out[0]!.stump).toBe(stump)
    expect(stump.hidden).toBe(false)
    const st2 = newPropStream(1, centres)
    updatePropStream(st2, x, z, Infinity, felled)
    const shown = [...st2.tiles.get(`${tx},${tz}`)!.stumps.values()].filter((p) => !p.hidden)
    expect(shown.map((p) => treeKey(p))).toEqual([treeKey(c)])
    const st3 = newPropStream(1, centres)
    updatePropStream(st3, x, z, Infinity)
    expect([...st3.tiles.get(`${tx},${tz}`)!.stumps.values()].some((p) => !p.hidden)).toBe(false)
  })
  it('Q473: a forest tree is felled like a palm; its stump is made on demand (no hidden instance a tile) and joins the drawn ones, also in a tile laid out again', () => {
    const q = getForests(1)[0]!, T = TUNING.props.tile, centres = placeVillages(1)
    const st = newPropStream(1, centres)
    updatePropStream(st, q.x, q.z, Infinity)
    const forestTree = (t: typeof st.tiles extends Map<string, infer V> ? V : never) => t.colliders.find((k, i) => k.kind === 'palm' && t.solidProps[i]!.kind === 'forest')
    const tile = [...st.tiles.values()].find((t) => forestTree(t))!
    const c = forestTree(tile)!
    const tree = tile.solidProps[tile.colliders.indexOf(c)]!
    expect(tile.stumps.has(tree)).toBe(false)
    expect(tile.lazyStumps.get(tree)!.model).toBe(STUMP_MODEL)
    const felled: Felled = new Map()
    const out = fell(st, felled, [c])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ rebuild: true, tileKey: tile.key })
    expect(tile.stumps.get(tree)).toBe(out[0]!.stump)
    expect(tile.revealed).toEqual([out[0]!.stump]) // the view draws it as the tile's small set
    expect(tile.lazyStumps.has(tree)).toBe(false)
    expect(tile.props).not.toContain(tree)
    // the same tile laid out again with the felled map: the stump is among the drawn ones, hidden = false
    const st2 = newPropStream(1, centres)
    updatePropStream(st2, (tile.tx + 0.5) * T, (tile.tz + 0.5) * T, Infinity, felled)
    const shown = [...st2.tiles.get(tile.key)!.stumps.values()]
    expect(shown.filter((p) => !p.hidden).map((p) => treeKey(p))).toEqual([treeKey(c)])
    // regrowing far away puts it back
    const rel = regrow(st2, felled, TUNING.trees.regrowTime + 1, q.x + 5000, q.z)
    expect(rel.map((t) => t.key)).toContain(tile.key)
  })
  it('only palms are felled', () => {
    const st = newPropStream(1, [])
    const felled: Felled = new Map()
    expect(fell(st, felled, [{ x: 1, z: 1, r: 1, kind: 'rock' }])).toEqual([])
    expect(felled.size).toBe(0)
  })
  it('Q784 nightfall: the game counts nothing down (dt 0); at nightfall every felled tree is due and grows back once the ship is away, reporting its key', () => {
    const { st, tile, c } = built()
    const felled: Felled = new Map()
    fell(st, felled, [c])
    const key = treeKey(c), far = TUNING.trees.regrowDistance + 10, grown: string[] = []
    expect(regrow(st, felled, 0, c.x + far, c.z, grown)).toEqual([]) // (before nightfall: waits, however far)
    expect(felled.get(key)).toBe(TUNING.trees.regrowTime)
    expect([isNightfall(undefined, true), isNightfall(false, true), isNightfall(true, true), isNightfall(true, false)]).toEqual([false, true, false, false]) // (a load at night is no nightfall; day to night once)
    expect(nightfall(felled)).toBe(1); expect(felled.get(key)).toBe(0)
    expect(nightfall(felled)).toBe(0) // (already due)
    expect(regrow(st, felled, 0, c.x + 5, c.z, grown)).toEqual([]); expect(grown).toEqual([]) // (the ship is next to it)
    expect(regrow(st, felled, 0, c.x + far, c.z, grown)).toEqual([tile]); expect(grown).toEqual([key])
  })
  it('the clock counts down; the palm grows back only when the clock is out AND the ship is far enough, then its tile is laid out again with it', () => {
    const { st, tile, c, x, z, tx, tz } = built()
    const felled: Felled = new Map()
    fell(st, felled, [c])
    const key = treeKey(c), far = TUNING.trees.regrowDistance + 10
    expect(regrow(st, felled, 100, c.x + far, c.z)).toEqual([])
    expect(felled.get(key)).toBeCloseTo(TUNING.trees.regrowTime - 100)
    // the clock is out, but the ship is next to the spot: it waits at 0
    expect(regrow(st, felled, 1000, c.x + 5, c.z)).toEqual([])
    expect(felled.get(key)).toBe(0)
    // the ship moves away: it grows back and the tile is released for a rebuild
    const released = regrow(st, felled, 0.1, c.x + far, c.z)
    expect(released).toEqual([tile])
    expect(felled.has(key)).toBe(false)
    expect(st.tiles.has(`${tx},${tz}`)).toBe(false)
    updatePropStream(st, x, z, Infinity, felled)
    const again = st.tiles.get(`${tx},${tz}`)!
    expect(again.colliders.some((k) => treeKey(k) === key)).toBe(true)
    // everything is back: props, colliders and the hash
    expect(again.props).toHaveLength(tile.props.length + 1)
    expect(again.colliders).toHaveLength(tile.colliders.length + 1)
    expect(st.hash.all.filter((k) => k.kind === 'palm').some((k) => treeKey(k) === key)).toBe(true)
  })
  it('a collider in no tile of the stream is ignored (it is not recorded, and nothing is removed)', () => {
    const { st } = built()
    const stray: Collider = { x: 5, z: 5, r: 0.55, kind: 'palm' }
    const felled: Felled = new Map()
    const total = st.hash.all.length
    expect(fell(st, felled, [stray])).toEqual([])
    expect(felled.size).toBe(0)
    expect(st.hash.all).toHaveLength(total)
  })
  it('a regrown palm near a tile edge releases only the tile that holds it', () => {
    const { st, tx, tz } = built()
    const T = TUNING.props.tile
    const live = st.tiles.size
    expect(live).toBeGreaterThan(1) // neighbours are live too
    const felled: Felled = new Map([[`${(tx * T + 1).toFixed(1)},${(tz * T + 1).toFixed(1)}`, 0]])
    const released = regrow(st, felled, 0.1, tx * T + 500, tz * T)
    expect(released.map((t) => t.key)).toEqual([`${tx},${tz}`])
    expect(st.tiles.size).toBe(live - 1)
  })
  it('a palm far from the ship with a live clock does not grow back early', () => {
    const { st, c } = built()
    const felled: Felled = new Map()
    fell(st, felled, [c])
    expect(regrow(st, felled, TUNING.trees.regrowTime - 1, c.x + 500, c.z)).toEqual([])
    expect(felled.has(treeKey(c))).toBe(true)
  })
})

describe('breakable palms: save format and rumble', () => {
  it('round-trips (with the remaining seconds), and malformed or v1 input is an empty map', () => {
    const m: Felled = new Map([['1.5,-2.0', 12.5], ['-300.2,40.0', 0]])
    expect(decodeFelled(encodeFelled(m))).toEqual(m)
    expect(decodeFelled(encodeFelled(new Map()))).toEqual(new Map())
    for (const bad of [null, undefined, '', 'nope', '1.5,2.0', '1.5,2.0;3.0,4.0', 'v1|1.5,2.0=3', 'v2|oops', 'v2|1.5,2.0=3;oops', 'v2|1.5,2.0=-3', '{"a":1}']) expect(decodeFelled(bad as string).size, String(bad)).toBe(0)
    expect(felledKey(7)).toBe('shifting-sands:felled:v2:seed7')
  })
  it('the crunch pulse is short and mostly weak, has its own cooldown, and is silent when muted', () => {
    const st = { lastT: -1 }
    const a = crunchPulse(10, st, false)!
    expect(a.weak).toBeGreaterThan(a.strong)
    expect(a.ms).toBeLessThan(120)
    expect(crunchPulse(10.1, st, false)).toBeNull()
    expect(crunchPulse(10.2, st, false)).not.toBeNull()
    expect(crunchPulse(20, { lastT: -1 }, true)).toBeNull()
  })
})

describe('breakable palms: the camera does not jerk', () => {
  it('a palm hit at speed changes the speed-derived camera field of view by only a little per frame', () => {
    const sc = sceneByName('palm-grove')!
    // run the real scene frame by frame and follow what the camera would do with the same smoothing as main.ts
    setTerrainOverride(sc.terrain)
    const world = sceneWorld(sc)!
    setPads(world.pads)
    const props = scenePropStream(sc)!
    const s = sceneStart(sc)
    const felled: Felled = new Map()
    const wind = sceneWind(sc)
    let fov = fovForSpeed(Math.hypot(s.vx, s.vz)), worst = 0, hits = 0, lastRaw = fov, worstRaw = 0
    for (let i = 0; i < 60 * 30; i++) {
      if (i % 10 === 0) updatePropStream(props, s.x, s.z, Infinity, felled)
      stepShip(s, sc.script(i / 60), wind, sc.seed, 1 / 60, layered(world.hash, props.hash))
      if (s.broken?.length) { fell(props, felled, s.broken); hits++ }
      const raw = fovForSpeed(Math.hypot(s.vx, s.vz))
      const next = smoothFov(fov, raw, 1 / 60)
      worst = Math.max(worst, Math.abs(next - fov))
      worstRaw = Math.max(worstRaw, Math.abs(raw - lastRaw))
      fov = next
      lastRaw = raw
    }
    expect(hits).toBeGreaterThanOrEqual(1)
    expect(worst).toBeLessThan(0.1) // degrees per frame
    expect(worstRaw).toBeLessThan(0.1) // even the unsmoothed target no longer jumps: the loss is spread
  })
})

describe('breakable palms: palm-grove scene', () => {
  it('fells palms on its run, deterministically, and keeps going', () => {
    const sc = sceneByName('palm-grove')!
    const a = runScene(sc), b = runScene(sc)
    expect(a).toEqual(b)
    expect(a.felled).toBeGreaterThanOrEqual(1)
    expect(a.maxSpeed).toBeGreaterThan(8)
  })
})

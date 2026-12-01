// Q818 S2: the render centre. Detail (lights, glows, traffic, finds, logos, dust, dune order, regrowth, camp fade) follows the camera's look-at; gameplay stays on the ship.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { steppedInFull } from '../src/sim/traffic.ts'
import { fell, regrow, treeKey, type Felled } from '../src/sim/trees.ts'
import { getWorld } from '../src/sim/world.ts'
import { layoutTile, newPropStream, updatePropStream } from '../src/sim/props.ts'
import { TUNING } from '../src/sim/tuning.ts'

const main = readFileSync('src/main.ts', 'utf8')
const body = (head: string): string => { const i = main.indexOf(head); expect(i, head).toBeGreaterThan(0); return main.slice(i, main.indexOf('\n}\n', i)) }

describe('regrow: a second "not in view" point', () => {
  const setup = () => {
    const centres = getWorld(1).villages.map((v) => v.village)
    for (let tx = -3; tx < 3; tx++) for (let tz = -3; tz < 3; tz++) if (layoutTile(1, tx, tz, centres).colliders.some((c) => c.kind === 'palm')) {
      const T = TUNING.props.tile, st = newPropStream(1, centres)
      updatePropStream(st, (tx + 0.5) * T, (tz + 0.5) * T, Infinity)
      const c = st.tiles.get(`${tx},${tz}`)!.colliders.find((k) => k.kind === 'palm')!
      return { st, c }
    }
    throw new Error('no palm tile')
  }
  it('a palm due to regrow waits while the view point is near it, and grows back once both points are far', () => {
    const { st, c } = setup(), far = TUNING.trees.regrowDistance + 10
    const felled: Felled = new Map(); fell(st, felled, [c]); felled.set(treeKey(c), 0)
    expect(regrow(st, felled, 0, c.x + far, c.z, undefined, { x: c.x + 5, z: c.z })).toEqual([]) // (the ship is away, the camera looks at it)
    expect(felled.has(treeKey(c))).toBe(true)
    const grown: string[] = []
    expect(regrow(st, felled, 0, c.x + far, c.z, grown, { x: c.x - far, z: c.z })).toHaveLength(1)
    expect(grown).toEqual([treeKey(c)])
  })
  it('without the view point it is the ship alone, as before', () => {
    const { st, c } = setup(), far = TUNING.trees.regrowDistance + 10
    const felled: Felled = new Map(); fell(st, felled, [c]); felled.set(treeKey(c), 0)
    expect(regrow(st, felled, 0, c.x + far, c.z)).toHaveLength(1)
  })
})

describe('main.ts wiring: the render centre', () => {
  it('viewCentre is the zoomed glass\'s ground point (S3), else the camera look-at, the ship when there is none or with ?viewfocus=off', () => {
    expect(main).toContain('const viewCentre = ')
    expect(main).toMatch(/viewCentre = \(\)[^\n]*VIEWFOCUS_OFF \? \{ x: sim\.x, z: sim\.z \} : glassPoint \?\? \(camPoseNow \? \{ x: camPoseNow\.ax, z: camPoseNow\.az \} : \{ x: sim\.x, z: sim\.z \}\)/)
    expect(main).toContain('glassPoint = !VIEWFOCUS_OFF && glass.on ? glassFocusPoint(glass, glassViewEye(),')
  })
  it('the frame loop\'s lights, glows and the lighthouse pool read the render centre', () => {
    const frame = main.slice(main.indexOf('fireGlows.length = 0'))
    expect(frame).toContain('const vc = viewCentre()')
    expect(frame).toContain('updateLanterns(lamps, lampVillages, vc.x, vc.z, lampNight)')
    expect(frame).toContain('vesselLights?.update(lightVessels(), vc.x, vc.z, lampNight)')
    expect(frame).toMatch(/lighthouseList, vc\.x, vc\.z, daylight\.night, worldShown/)
    const glows = frame.slice(0, frame.indexOf('const lampNight'))
    expect(glows.match(/Math\.hypot\([^)]*vc\.x[^)]*\) < 600/g)).toHaveLength(2) // both fireGlows loops
    expect(glows).not.toMatch(/sim\.x/)
  })
  it('traffic, finds, logos, vessel fx, dune remesh, regrow and camp fade use it', () => {
    expect(main).toContain('trafficView?.update(shown, vcTraffic.x, vcTraffic.z')
    expect(main).toContain('findView?.sync(findList, findsVersion + findHideBump, vcFinds.x, vcFinds.z')
    expect(body('function updateFleetLogos(): void {')).toMatch(/Math\.hypot\(p\.x - vc\.x, p\.z - vc\.z\) <= range/)
    const fx = body('function fxVessels(forTrails = false): ShipFxState[] {')
    expect(fx).toContain('Math.hypot(sp.x - vc.x, sp.z - vc.z) > 250')
    expect(fx).toContain('Math.hypot(k.x - (forTrails ? sim.x : vc.x), k.z - (forTrails ? sim.z : vc.z)) > 250')
    expect(fx).toContain("{ ...sim, id: 'player'") // (the player's own entry stays the ship)
    expect(body('function remeshDunes(scrubbing: boolean): number {')).toMatch(/vc = viewCentre\(\), px = vc\.x, pz = vc\.z/)
    expect(main).toContain('regrow(propStream, felled, 0, sim.x, sim.z, grown, viewCentre())')
    expect(body('function updateCamps(): void {')).toMatch(/campFadeRange \|\| Math\.hypot\(st\.x - vc\.x, st\.z - vc\.z\) <= TUNING\.stranded\.campFadeRange/)
  })
  it('the repair and lighting scenes\' one-off lighthouse updates and all gameplay stay on the ship', () => {
    expect(main.split('\n').filter((l) => /updateLighthouses\(lighthouseList\.map/.test(l)).every((l) => l.includes('sim.x, sim.z'))).toBe(true)
    for (const head of ['function stepAgents(now: number): void {', 'function skiffCtx(): SkiffCtx {']) expect(body(head)).not.toMatch(/viewCentre/)
    for (const l of main.split('\n').filter((q) => /stepTraffic\(|stepSkiffs\(|stepAgents\(|jumpWatch\.|audio\.|rumblePulse\(/.test(q))) expect(l).not.toMatch(/viewCentre/)
  })
})

describe('far traders are drawn smoothed (Q819)', () => {
  it('steppedInFull is the stepTraffic test: within fullRange of the player, or no player', () => {
    const R = TUNING.traffic.fullRange
    expect(steppedInFull({ x: R, z: 0 }, { x: 0, z: 0 })).toBe(true)
    expect(steppedInFull({ x: R + 1, z: 0 }, { x: 0, z: 0 })).toBe(false)
    expect(steppedInFull({ x: 1e6, z: 0 })).toBe(true)
    expect(readFileSync('src/sim/traffic.ts', 'utf8')).toContain('const near = steppedInFull(t, ctx.player)') // (one test for stepping and drawing)
  })
  it('main.ts draws a trader (and gives it dust and wake) smoothed within the range of the render centre, not only while stepped in full; the player\'s own boat and sail logo are exempt from the range test', () => {
    expect(main).toContain('shipSmooth.update(t.id, t, full, dt)')
    expect(main).not.toMatch(/p && t && steppedInFull\(t, sim\) \? \{ id: t\.id/)
    expect(body('function fxVessels(forTrails = false): ShipFxState[] {')).toContain('shipSmooth.pose(t.id)')
    expect(body('function updateFleetLogos(): void {')).toContain("logo && (id === 'player' || Math.hypot(p.x - vc.x, p.z - vc.z) <= range")
    expect(readFileSync('src/render/traffic.ts', 'utf8')).toContain('if (!ownBoat && Math.hypot(p.x - px, p.z - pz) > range) continue')
  })
})

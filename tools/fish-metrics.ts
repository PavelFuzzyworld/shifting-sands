// Prints the sand fish school's per-animal spread and the reaction ripple (node tools/fish-metrics.ts): a ship sails 12 m/s, then veers 90 degrees; per fish, when its velocity first differs from its pre-veer one.
import { biomeSpot, getWorld } from '../src/sim/world.ts'
import { newSchoolState, stepSchool } from '../src/sim/sandfish.ts'

const SEED = 1, spot = biomeSpot(getWorld(SEED), 'dunes')
const st = newSchoolState(SEED), ship = { x: spot.x, z: spot.z, vx: 0, vz: -12 }
const dt = 1 / 60
let t = 0
const step = (): void => { ship.x += ship.vx * dt; ship.z += ship.vz * dt; stepSchool(st, ship, SEED, dt); t += dt }
while (!st.school && t < 30) step()
for (let i = 0; i < 60 * 25; i++) step()
const sc = st.school!, n = sc.fish.length
const sp = sc.fish.map((f) => f.speed), hd = sc.fish.map((f) => f.heading)
const circ = Math.hypot(hd.reduce((a, h) => a + Math.sin(h), 0), hd.reduce((a, h) => a + Math.cos(h), 0)) / n
console.log(`fish ${n}; speed min/max ${Math.min(...sp).toFixed(1)}/${Math.max(...sp).toFixed(1)}; heading order parameter ${circ.toFixed(3)} (1 = all identical)`)
// CONTROL: a twin school (same seed, same history) whose ship keeps going straight; a fish has "reacted" when it differs from its twin by more than 1 m/s
const twin = JSON.parse(JSON.stringify(st)) as typeof st, tship = { ...ship }, t0 = t, react: number[] = sc.fish.map(() => -1)
const dist = sc.fish.map((f) => Math.hypot(f.x - ship.x, f.z - ship.z))
ship.vx = -12; ship.vz = 0
for (let i = 0; i < 60 * 6; i++) {
  step(); tship.x += tship.vx * dt; tship.z += tship.vz * dt; stepSchool(twin, tship, SEED, dt)
  sc.fish.forEach((f, k) => { const g = twin.school!.fish[k]!; if (react[k]! < 0 && Math.hypot(f.vx - g.vx, f.vz - g.vz) > 1) react[k] = t - t0 })
}
sc.fish.map((f, k) => ({ k, d: dist[k]!, r: react[k]!, delay: f.delay })).sort((a, b) => a.d - b.d).forEach((o) => console.log(`fish ${o.k}: ${o.d.toFixed(0)} m from ship, own delay ${o.delay.toFixed(2)} s, reacted after ${o.r.toFixed(2)} s`))
let worst = 0
for (const f of sc.fish) worst = Math.max(worst, Math.hypot(f.x - ship.x, f.z - ship.z))
console.log(`farthest ${worst.toFixed(0)} m`)

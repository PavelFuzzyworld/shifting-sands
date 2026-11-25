import { describe, expect, it } from 'vitest'
import { describeAt, groundKind } from '../src/sim/mapDescribe.ts'
import { describeText, DESCRIBE_TEXT } from '../src/content/mapDescribe.ts'
import { TUNING } from '../src/sim/tuning.ts'

const all = () => true
describe('the map cursor names what it points at (Pavel, 2026-11-18)', () => {
  it('uncharted where the map is not drawn yet; the ship and a waypoint are still named there', () => {
    expect(describeAt(0, 0, { seed: 1, explored: () => false }).id).toBe('uncharted')
    expect(describeAt(0, 0, { seed: 1, explored: () => false, ship: { x: 0, z: 0 } }).id).toBe('ship')
    expect(describeAt(500, 0, { seed: 1, explored: () => false, waypoint: { x: 500, z: 0 } }).id).toBe('waypoint')
  })
  it('marks come first: the ship, then a found village (by name), not an unknown one', () => {
    const c = { seed: 1, explored: all, ship: { x: 0, z: 0 }, villages: [{ x: 300, z: 0, name: 'Saltwick', known: true }, { x: -300, z: 0, name: 'Hidden', known: false }] }
    expect(describeAt(3, 0, c).id).toBe('ship')
    expect(describeAt(320, 10, c)).toEqual({ id: 'village', name: 'Saltwick' })
    expect(describeAt(-300, 0, c).id).not.toBe('village')
    expect(describeText('village', { name: 'Saltwick' })).toBe('Saltwick')
  })
  it('the edge of the world is the rim; elsewhere the ground has words', () => {
    const edge = TUNING.world.size / 2 - 2
    expect(groundKind(1, edge, 0)).toBe('rim')
    for (let i = 0; i < 40; i++) { const id = groundKind(1, (i * 37) % 1200 - 600, (i * 53) % 1200 - 600); expect(DESCRIBE_TEXT[id]).toBeTruthy() }
  })
  it('Q715: Edith\'s mark is named once it is on the map', () => {
    expect(describeAt(305, 10, { seed: 1, explored: all, statue: { x: 300, z: 0 } }).id).toBe('statue')
    expect(describeAt(305, 10, { seed: 1, explored: all }).id).not.toBe('statue')
    expect(describeText('statue')).toMatch(/Edith/)
  })
  it('a mark reaches further when the map is zoomed out', () => {
    const c = { seed: 1, explored: all, lighthouses: [{ x: 0, z: 0 }] }
    expect(describeAt(60, 0, c).id).not.toBe('lighthouse')
    expect(describeAt(60, 0, { ...c, mPerPx: 8 }).id).toBe('lighthouse')
  })
})

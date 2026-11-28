// Q742 (Pavel 2026-11-28): "currently dragging a finger to the right, makes the landscape move to the left. and that feels unnatural": in the spyglass a finger drags the LANDSCAPE, both ways, whatever the Invert setting.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { newGlass, turnGlass, viewDir } from '../src/sim/spyglass.ts'
import { mouseLookTurn } from '../src/input/mouseLook.ts'

const src = readFileSync('src/main.ts', 'utf8')
const line = src.split('\n').find((l) => l.includes('touchOut.lookDx * TUNING.touch.look / z')) ?? ''
const K = 0.01, z = 1, eye = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }
/** The spyglass touch step as main.ts does it (pinned to its source below), then where the view looks. */
const afterDrag = (lookDx: number, lookDy: number, invertY: boolean): { x: number; y: number; z: number } => {
  const g = newGlass()
  const tx = -lookDx * K / z, ty = -(invertY ? 1 : -1) * lookDy * K / z
  turnGlass(g, tx, ty, invertY)
  return viewDir(eye as never, g.yaw, g.pitch)
}

const mouseLine = src.split('\n').find((l) => l.includes('mouseLookTurn(mouseDeltaScreen.x, mouseDeltaScreen.y, TUNING.camera.mouseLook, true)')) ?? ''
/** The spyglass mouse step as main.ts does it (pinned below). */
const afterMouse = (dx: number, dy: number, invertY: boolean): { x: number; y: number; z: number } => {
  const g = newGlass(), t = mouseLookTurn(dx, dy, K, true)
  turnGlass(g, t.yaw / z, (invertY ? 1 : -1) * t.pitch / z, invertY)
  return viewDir(eye as never, g.yaw, g.pitch)
}
describe('Q742 spyglass mouse drag (desktop)', () => {
  it('the main.ts line is the one modelled here', () => {
    expect(mouseLine).toMatch(/tx \+= t\.yaw \/ z; ty \+= \(TUNING\.camera\.invertY \? 1 : -1\) \* t\.pitch \/ z/)
  })
  for (const invertY of [true, false]) {
    it(`dragging right turns the view left, down tilts it up (the landscape follows the mouse), invertY ${invertY}`, () => {
      expect(afterMouse(30, 0, invertY).x).toBeLessThan(0)
      expect(afterMouse(0, 30, invertY).y).toBeGreaterThan(0)
    })
  }
})

describe('Q742 spyglass touch drag', () => {
  it('the main.ts line is the one modelled here', () => {
    expect(line).toMatch(/tx -= touchOut\.lookDx \* TUNING\.touch\.look \/ z/)
    expect(line).toMatch(/ty -= \(TUNING\.camera\.invertY \? 1 : -1\) \* touchOut\.lookDy \* TUNING\.touch\.look \/ z/)
  })
  for (const invertY of [true, false]) {
    it(`a finger dragged right turns the view LEFT (the landscape slides right with it), invertY ${invertY}`, () => {
      expect(afterDrag(30, 0, invertY).x).toBeLessThan(0) // facing -z at yaw 0, -x is left
    })
    it(`a finger dragged down tilts the view UP (the landscape slides down with it), invertY ${invertY}`, () => {
      expect(afterDrag(0, 30, invertY).y).toBeGreaterThan(0)
    })
  }
})

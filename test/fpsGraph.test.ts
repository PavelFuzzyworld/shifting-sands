import { describe, expect, it } from 'vitest'
import { FPS_SAMPLES, frameTimes, sampleFrame } from '../src/ui/fpsGraph.ts'

describe('fps graph sampling (Q245)', () => {
  it('records nothing on the first call, the gaps after, caps a stall at 1000 ms and keeps the last 180', () => {
    sampleFrame(1000)
    expect(frameTimes()).toEqual([])
    sampleFrame(1016)
    expect(frameTimes()).toEqual([16])
    sampleFrame(6016) // a 5 s stall
    expect(frameTimes()).toEqual([16, 1000])
    for (let i = 1; i <= FPS_SAMPLES + 20; i++) sampleFrame(6016 + i * 17)
    const t = frameTimes()
    expect(t.length).toBe(FPS_SAMPLES)
    expect(t.every((x) => Math.abs(x - 17) < 1e-3)).toBe(true)
  })
})

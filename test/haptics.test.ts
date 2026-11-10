import { describe, expect, it } from 'vitest'
import { CONT_INTERVAL_MS, CONT_MS, createHaptics, END_MARGIN_MS, MAX_MS, MIN_GAP_MS, WATCHDOG_MS } from '../src/input/haptics.ts'

function rig() {
  let t = 10_000
  const calls: { type: string; params: Record<string, number> }[] = []
  let resets = 0
  const actuator = {
    playEffect: (type: string, params: Record<string, number>) => { calls.push({ type, params }); return Promise.resolve() },
    reset: () => { resets++; return Promise.resolve() },
  }
  const h = createHaptics({ actuators: () => [actuator], now: () => t })
  return { h, calls, resets: () => resets, advance: (ms: number) => { t += ms } }
}
const silent = (c: { params: Record<string, number> }) => c.params.strongMagnitude === 0 && c.params.weakMagnitude === 0

describe('haptics', () => {
  it('plays a pulse with the requested strengths and duration, scaled by the master setting', () => {
    const { h, calls } = rig()
    h.scale = 0.5
    expect(h.pulse(0.8, 0.4, 300)).toBe(true)
    expect(calls[0]!.params).toMatchObject({ duration: 300, strongMagnitude: 0.4, weakMagnitude: 0.2 })
    expect(h.active()).toBe(true)
  })
  it('plays nothing when the setting is off, and caps a rumble at 5 s', () => {
    const { h, calls } = rig()
    h.scale = 0
    expect(h.pulse(1, 1, 100)).toBe(false)
    h.scale = 1
    h.pulse(1, 1, 99_999)
    expect(calls.at(-1)!.params.duration).toBe(MAX_MS)
  })
  it('drops a weaker effect that follows too soon, but lets a stronger one through', () => {
    const { h, calls, advance } = rig()
    h.pulse(0.6, 0.6, 100)
    advance(MIN_GAP_MS - 10)
    expect(h.pulse(0.3, 0.3, 100)).toBe(false)
    expect(h.pulse(0.9, 0.3, 100)).toBe(true)
    expect(calls.length).toBe(2)
  })
  it('sends no stop while an effect should still be running', () => {
    const { h, calls, advance } = rig()
    h.pulse(1, 1, 5000)
    for (let i = 0; i < 40; i++) { advance(100); h.update() }
    expect(calls.filter(silent).length).toBe(0)
    expect(h.watchdogStops).toBe(0)
  })
  it('silences the pads after the expected end, then again every WATCHDOG_MS', () => {
    const { h, calls, resets, advance } = rig()
    h.pulse(1, 1, 300)
    advance(300 + END_MARGIN_MS - 1)
    h.update()
    expect(calls.filter(silent).length).toBe(0)
    advance(WATCHDOG_MS)
    h.update()
    expect(calls.filter(silent).length).toBe(1)
    expect(resets()).toBe(1)
    advance(100)
    h.update()
    expect(calls.filter(silent).length).toBe(1) // not again before WATCHDOG_MS
    advance(WATCHDOG_MS)
    h.update()
    expect(calls.filter(silent).length).toBe(2)
    expect(h.watchdogStops).toBe(2)
  })
  it('stopAll silences at once and ends the active state', () => {
    const { h, calls } = rig()
    h.pulse(1, 1, 5000)
    h.stopAll()
    expect(calls.filter(silent).length).toBe(1)
    expect(h.active()).toBe(false)
  })
  it('survives pads without rumble hardware', () => {
    const h = createHaptics({ actuators: () => [{}], now: () => 0 })
    expect(() => { h.pulse(1, 1, 100); h.stopAll(); h.update() }).not.toThrow()
  })
  it('after stopAll the watchdog waits a full interval, and a new pulse makes it active again', () => {
    const { h, calls, advance } = rig()
    h.pulse(1, 1, 200)
    h.stopAll()
    advance(1000)
    h.update()
    expect(calls.filter(silent).length).toBe(1) // only the stopAll one
    expect(h.pulse(1, 1, 200)).toBe(true)
    expect(h.active()).toBe(true)
  })
  it('a newer, shorter effect replaces the running one (the end moves earlier)', () => {
    const { h, advance } = rig()
    h.pulse(0.5, 0.5, 5000)
    advance(100)
    h.pulse(1, 1, 100)
    advance(100 + END_MARGIN_MS + 10)
    expect(h.active()).toBe(false)
  })
  it('a continuous channel plays as short repeating effects, and stops by itself when it is cleared', () => {
    const { h, calls, advance } = rig()
    h.setContinuous('sand', 0, 0.4)
    h.update()
    expect(calls.length).toBe(1)
    expect(calls[0]!.params).toMatchObject({ duration: CONT_MS, strongMagnitude: 0, weakMagnitude: 0.4 })
    advance(CONT_INTERVAL_MS - 20)
    h.update()
    expect(calls.length).toBe(1) // not yet
    advance(30)
    h.update()
    expect(calls.length).toBe(2) // re-sent after the interval
    h.setContinuous('sand', 0, 0)
    advance(CONT_INTERVAL_MS + 10)
    h.update()
    expect(calls.filter((c) => (c.params.weakMagnitude ?? 0) > 0).length).toBe(2) // nothing new played
  })
  it('channels merge by the strongest level per motor, and a big change is sent at once', () => {
    const { h, calls, advance } = rig()
    h.setContinuous('sand', 0, 0.3)
    h.setContinuous('slide', 0.6, 0.1)
    h.update()
    expect(calls[0]!.params).toMatchObject({ strongMagnitude: 0.6, weakMagnitude: 0.3 })
    advance(MIN_GAP_MS)
    h.setContinuous('slide', 1, 0.1)
    h.update()
    expect(calls.length).toBe(2)
    expect(calls[1]!.params.strongMagnitude).toBe(1)
  })
  it('a transient pulse wins over continuous channels while it runs', () => {
    const { h, calls, advance } = rig()
    h.setContinuous('sand', 0, 0.3)
    h.pulse(1, 1, 400)
    const n = calls.length
    for (let i = 0; i < 5; i++) { advance(50); h.update() }
    expect(calls.length).toBe(n)
    advance(300)
    h.update()
    expect(calls.length).toBe(n + 1) // continuous resumes after the pulse
  })
  it('the master scale and stopAll apply to continuous channels', () => {
    const { h, calls } = rig()
    h.scale = 0.5
    h.setContinuous('sand', 0, 0.8)
    h.update()
    expect(calls[0]!.params.weakMagnitude).toBeCloseTo(0.4)
    h.stopAll()
    h.update()
    expect(calls.filter((c) => (c.params.weakMagnitude ?? 0) > 0).length).toBe(1)
  })
  it('a stream of big level changes is rate-limited, never one effect per frame', () => {
    const { h, calls, advance } = rig()
    for (let i = 0; i < 30; i++) { h.setContinuous('brake', i % 2, (i + 1) % 2); advance(16); h.update() }
    expect(calls.length).toBeLessThanOrEqual(Math.ceil((30 * 16) / MIN_GAP_MS) + 1)
  })
  it('the watchdog silences the pads shortly after continuous rumble ends', () => {
    const { h, calls, advance } = rig()
    h.setContinuous('sand', 0, 0.4)
    h.update()
    h.setContinuous('sand', 0, 0)
    advance(CONT_MS + END_MARGIN_MS + WATCHDOG_MS)
    h.update()
    expect(calls.filter(silent).length).toBe(1)
  })
  it('plays no rumble when the master scale is 0, nor while muted (until unmuted)', () => {
    const { h, calls, advance } = rig()
    const rumbles = () => calls.filter((c) => !silent(c)).length
    h.scale = 0
    h.setContinuous('sand', 0, 0.5)
    h.update()
    expect(rumbles()).toBe(0)
    h.scale = 1
    h.muted = true
    advance(200)
    h.update()
    expect(rumbles()).toBe(0)
    h.muted = false
    advance(200)
    h.update()
    expect(rumbles()).toBe(1)
  })
  it('a muted game stays quiet even though the channels are set every frame (the stop button)', () => {
    const { h, calls, advance } = rig()
    h.muted = true
    h.stopAll()
    const silentOnly = calls.length
    for (let i = 0; i < 20; i++) { h.setContinuous('sand', 0, 0.5); advance(16); h.update() }
    expect(calls.filter((c) => (c.params.weakMagnitude ?? 0) > 0).length).toBe(0)
    expect(calls.length).toBe(silentOnly)
  })
  it('ignores NaN levels instead of poisoning the other channels', () => {
    const { h, calls } = rig()
    h.setContinuous('a', NaN, NaN)
    h.setContinuous('b', 0.5, 0.2)
    h.update()
    expect(calls[0]!.params).toMatchObject({ strongMagnitude: 0.5, weakMagnitude: 0.2 })
  })
})

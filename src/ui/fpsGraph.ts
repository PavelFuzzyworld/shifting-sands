// A frame-time graph (Q245, Pavel 2026-11-12: "make fps a graph display, instead of just current value"). One bar per frame for the last N frames, tall = slow:
// green under 18 ms (about 60 fps), yellow under 34 ms (30 fps), red above; thin lines at 16.7 and 33 ms. Pure sampling is separate from drawing so it can be tested.
import { Color, drawLine, drawTextScreen, vec2 } from 'littlejsengine'

export const FPS_SAMPLES = 180
const MAX_MS = 50
const ring = new Float32Array(FPS_SAMPLES)
let head = 0, count = 0, last = 0

/** Records the time since the previous call (call once per rendered frame). */
export function sampleFrame(nowMs: number): void {
  if (last > 0) { ring[head] = Math.min(nowMs - last, 1000); head = (head + 1) % FPS_SAMPLES; count = Math.min(count + 1, FPS_SAMPLES) }
  last = nowMs
}

/** The recorded frame times, oldest first (ms). */
export function frameTimes(): number[] {
  const out: number[] = []
  for (let i = 0; i < count; i++) out.push(ring[(head - count + i + FPS_SAMPLES) % FPS_SAMPLES]!)
  return out
}

const GREEN = new Color(0.4, 1, 0.4, 0.9), YELLOW = new Color(1, 0.9, 0.3, 0.9), RED = new Color(1, 0.3, 0.3, 0.95), GUIDE = new Color(1, 1, 1, 0.35)

/** Draws the graph with its bottom-left corner at (x, y) in screen pixels (y down), `w` x `h` pixels. */
export function drawFpsGraph(x: number, y: number, w = 270, h = 70): void {
  const ts = frameTimes()
  const bar = w / FPS_SAMPLES
  const top = y - h
  drawLine(vec2(x, y), vec2(x + w, y), 1, GUIDE, vec2(), 0, false, true)
  for (const ms of [16.7, 33.3]) {
    const gy = y - Math.min(1, ms / MAX_MS) * h
    drawLine(vec2(x, gy), vec2(x + w, gy), 1, GUIDE, vec2(), 0, false, true)
  }
  ts.forEach((ms, i) => {
    const bx = x + (FPS_SAMPLES - ts.length + i) * bar + bar / 2
    drawLine(vec2(bx, y), vec2(bx, y - Math.min(1, ms / MAX_MS) * h), Math.max(1, bar), ms < 18 ? GREEN : ms < 34 ? YELLOW : RED, vec2(), 0, false, true)
  })
  const recent = ts.slice(-60), avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0, worst = recent.length ? Math.max(...recent) : 0
  drawTextScreen(`${avg > 0 ? (1000 / avg).toFixed(0) : '-'} fps   worst ${worst.toFixed(0)} ms (last 1 s)`, vec2(x, top - 10), 16, new Color(1, 1, 1, 0.9), 2, new Color(0, 0, 0, 1), 'left')
}

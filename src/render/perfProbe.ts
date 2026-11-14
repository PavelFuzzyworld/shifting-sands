// The performance probes (Q294): cheap timing marks, a GL draw-call counter, an optional GPU timer and the device facts for the report. The pure controller that reads them is
// src/sim/perf.ts. Nothing here allocates per frame: one reused phases object, fixed-signature wrappers, a small ring of timer queries.
//
// Frame order (LittleJS 1.29.1): gameUpdate x0..3 -> preRender plugins (Render3DPlugin draws the whole 3D pass here) -> gameRender -> engine objects -> gameRenderPost (HUD) ->
// render plugins (the post-process pass) -> glFlush. So: `installProbeStart` adds a preRender-only plugin BEFORE `new Render3DPlugin()` (frame start), `installProbeEnd` adds a
// render-only plugin AFTER `setupPostFx()` (frame end), `probeAfter3D` is the real gameRender (marks the end of the 3D pass).
// Update time (the sim ticks since the last frame) is added to the frame's CPU time; the draw submission is CPU time too (the GPU runs on after it, so GPU-bound frames show a low cpu).
import { engineAddPlugin, glContext } from 'littlejsengine'
import { PHASES, type Phase } from '../sim/perf.ts'
import type { DeviceInfo } from '../sim/perfReport.ts'

export interface Probe {
  /** Frame start (seconds, performance.now() / 1000) and the time since the previous frame start (ms; 0 on the first frame). */
  t: number
  dt: number
  /** CPU ms of this frame: the update ticks since the last frame plus start-to-end of the render. */
  cpu: number
  /** GPU ms of a recent frame (the timer lags 2+ frames), NaN without the extension. */
  gpu: number
  /** GL draw calls this frame (the 3D pass, the 2D batches, the post pass). */
  draws: number
  /** Per-phase ms of this frame (updates accumulate over the ticks of the frame). Reused: do not keep a reference past the frame. */
  phases: Record<Phase, number>
}

const phases = {} as Record<Phase, number>
for (const p of PHASES) phases[p] = 0
export const probe: Probe = { t: 0, dt: 0, cpu: 0, gpu: NaN, draws: 0, phases }

let lapT = 0 // last lap time (ms)
let updMs = 0 // update time this frame (ms)
let updStart = 0
let renderStart = 0
let lastStart = -1
let drawsNow = 0

const now = (): number => performance.now()

/** Call at the top / bottom of gameUpdate: the update time of the tick counts toward the frame's CPU time. */
export function updateBegin(): void { updStart = lapT = now() }
export function updateEnd(): void { updMs += now() - updStart }
/** Adds the time since the last lap (or updateBegin) to `phase` and starts the next lap. */
export function lap(phase: Phase): void { const t = now(); phases[phase] += t - lapT; lapT = t }
/** Starts the next lap without crediting the time since the last one to any phase (work that no phase owns). */
export function lapSkip(): void { lapT = now() }
/** The real gameRender (passed to engineInit): the 3D pass is done. */
export function probeAfter3D(): void { lap('draw3d') }

/** Busy-waits `ms` (the burn test hook: forces slow frames, ?burn=N / TUNING.perf.burnMs). */
export function burn(ms: number): void { const end = now() + ms; while (now() < end) { /* spin */ } }

// --- GL draw counter: the engine's own drawCount is the 2D batch counter only; the 3D renderer issues its own GL calls
let wrapped = false
function wrapDraws(gl: WebGL2RenderingContext): void {
  if (wrapped) return
  wrapped = true
  const e = gl.drawElements, a = gl.drawArrays, ei = gl.drawElementsInstanced, ai = gl.drawArraysInstanced
  gl.drawElements = function (mode: number, count: number, type: number, offset: number): void { drawsNow++; e.call(gl, mode, count, type, offset) }
  gl.drawArrays = function (mode: number, first: number, count: number): void { drawsNow++; a.call(gl, mode, first, count) }
  gl.drawElementsInstanced = function (mode: number, count: number, type: number, offset: number, n: number): void { drawsNow++; ei.call(gl, mode, count, type, offset, n) }
  gl.drawArraysInstanced = function (mode: number, first: number, count: number, n: number): void { drawsNow++; ai.call(gl, mode, first, count, n) }
}

// --- GPU timer (EXT_disjoint_timer_query_webgl2: Chrome desktop and some Android; absent on Safari / Firefox / many phones: probe.gpu stays NaN)
interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
const POOL = 4
let ext: TimerExt | null = null
let queries: WebGLQuery[] = []
const issuedAt = new Float64Array(POOL).fill(-1) // frame number the query in a slot was issued in (-1 = free)
let frameNo = 0
let open = -1 // slot of the query begun this frame
function setupTimer(gl: WebGL2RenderingContext): void {
  try {
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null
    if (ext) for (let i = 0; i < POOL; i++) { const q = gl.createQuery(); if (q) queries.push(q) }
    if (queries.length < POOL) { ext = null; queries = [] }
  } catch { ext = null }
}
function timerBegin(gl: WebGL2RenderingContext): void {
  if (!ext) return
  for (let i = 0; i < POOL; i++) if (issuedAt[i]! < 0) { gl.beginQuery(ext.TIME_ELAPSED_EXT, queries[i]!); open = i; issuedAt[i] = frameNo; return }
}
function timerEnd(gl: WebGL2RenderingContext): void {
  if (!ext) return
  if (open >= 0) { gl.endQuery(ext.TIME_ELAPSED_EXT); open = -1 }
  let disjoint = false
  try { disjoint = !!gl.getParameter(ext.GPU_DISJOINT_EXT) } catch { /* ignore */ }
  for (let i = 0; i < POOL; i++) {
    if (issuedAt[i]! < 0 || issuedAt[i]! > frameNo - 2) continue // read only queries at least 2 frames old
    if (gl.getQueryParameter(queries[i]!, gl.QUERY_RESULT_AVAILABLE)) {
      if (!disjoint) probe.gpu = (gl.getQueryParameter(queries[i]!, gl.QUERY_RESULT) as number) / 1e6
      issuedAt[i] = -1
    } else if (issuedAt[i]! < frameNo - 8) issuedAt[i] = -1 // never came back: free the slot
  }
}

/** In gameInit BEFORE `new Render3DPlugin()`: marks the frame start (time, dt, timer begin, draw counter reset). */
export function installProbeStart(): void {
  if (glContext) { wrapDraws(glContext); setupTimer(glContext) }
  engineAddPlugin(undefined, undefined, undefined, undefined, () => {
    renderStart = now()
    probe.t = renderStart / 1000
    probe.dt = lastStart < 0 ? 0 : renderStart - lastStart
    lastStart = renderStart
    lapT = renderStart
    drawsNow = 0
    frameNo++
    if (glContext) timerBegin(glContext)
  })
}

/** In gameInit AFTER `setupPostFx()`: marks the frame end and calls `onFrame` with `probe` filled in (the callback must not keep the phases object). */
export function installProbeEnd(onFrame: () => void): void {
  engineAddPlugin(undefined, () => {
    lap('post')
    const end = now()
    if (glContext) timerEnd(glContext)
    probe.cpu = updMs + (end - renderStart)
    probe.draws = drawsNow
    onFrame()
    updMs = 0
    for (const p of PHASES) phases[p] = 0
  })
}

/** The device facts for the report: build, date, UA, GPU renderer string, screen, pixel ratio, touch. */
export function deviceInfo(touch: boolean): DeviceInfo {
  let gpu = ''
  try {
    const gl = glContext
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null
      gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    }
  } catch { /* leave empty */ }
  return {
    build: typeof __BUILD__ === 'string' ? __BUILD__ : 'unknown',
    date: new Date().toISOString().slice(0, 10),
    ua: navigator.userAgent,
    gpu,
    screenW: screen.width, screenH: screen.height, dpr: window.devicePixelRatio || 1,
    touch,
  }
}

/** True when the browser offers a GPU timer (the debug line says 'n/a' otherwise). */
export const hasGpuTimer = (): boolean => ext !== null

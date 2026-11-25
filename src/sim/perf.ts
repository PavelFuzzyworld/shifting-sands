// Performance monitor core (Q294): frame-time window, auto quality controller and a likely-cause guess. Pure (no engine, no DOM, no clock of its own:
// the caller passes every sample with its own time), so it is unit-tested with synthetic frame traces (test/perf.test.ts). The probes that
// produce the samples (src/render/perfProbe.ts), the levers (src/sim/quality.ts) and the report (src/sim/perfReport.ts) are separate.
// Cost: feed() writes into preallocated typed arrays (no per-frame allocation); the sorting work runs every 0.5 s at most.
// Units: times t in seconds, dt / cpu / gpu / budget in milliseconds.
import { LADDER } from './quality.ts'
import type { QualityMode } from './quality.ts'
import { TUNING } from './tuning.ts'

export type Phase = 'traffic' | 'agents' | 'ship' | 'chars' | 'fx' | 'trails' | 'chunks' | 'sand' | 'props' | 'lights' | 'draw3d' | 'hud' | 'post'
export const PHASES: readonly Phase[] = ['traffic', 'agents', 'ship', 'chars', 'fx', 'trails', 'chunks', 'sand', 'props', 'lights', 'draw3d', 'hud', 'post'] // ('sand', Q681: the drifting dunes' re-mesh and the light things riding them)
/** The per-frame counters (numeric part of FrameCtx), correlated with the frame time over 1 s buckets. */
export const CTX_FIELDS = ['chunks', 'propTiles', 'chars', 'lights', 'torches', 'particles', 'ships', 'draws', 'remesh'] as const
export type CtxField = typeof CTX_FIELDS[number]
const CTX_LABEL: Record<CtxField, string> = { chunks: 'terrain chunks', propTiles: 'prop tiles', chars: 'characters', lights: 'lights', torches: 'torches', particles: 'particles', ships: 'ships', draws: 'draw calls', remesh: 'dune re-meshes' }

export interface FrameCtx { key: string; chunks: number; propTiles: number; chars: number; lights: number; torches: number; particles: number; ships: number; draws: number; /** Q681: drifting chunks re-meshed this frame. */ remesh: number }
export interface FrameSample {
  /** Seconds (any origin, must not go backwards). */
  t: number
  /** Frame-to-frame time in ms. */
  dt: number
  /** CPU work time of the frame in ms (frame start to frame end marks). */
  cpu: number
  phases: Partial<Record<Phase, number>>
  /** GPU time in ms when the timer extension exists. */
  gpu?: number
  ctx: FrameCtx
  /** false while paused / map / tab hidden / loading / scene or level change: not used for decisions. */
  measured: boolean
}
/** failed[level] = seconds (from the start of this session) that going up TO that level stays barred; snapshot() hands back the seconds REMAINING so a saved value survives a reload. */
/** `history` = the last session's quality changes read back from the save; they are kept with t = EARLIER (very negative: "an earlier session") so they feed the A/B cause and the report but never the resolve step. */
export interface PerfOptions { budgetMs: number; mode: QualityMode; level: number; failed: Record<number, number>; history?: HistoryEntry[] }
export type PerfEvent = { kind: 'down' | 'up' | 'revert'; level: number; reason: string } | { kind: 'reportReady' }

export interface WindowStats { n: number; avg: number; p50: number; p95: number; p99: number; long: number; cpuP95: number }
export interface Cause { text: string; confidence: 'low' | 'medium' | 'high'; evidence: string[] }
export interface HistoryEntry { t: number; kind: 'down' | 'up' | 'revert'; level: number; reason: string; before: number | null; after: number | null }
export interface ContextStat { key: string; n: number; p50: number; p95: number }
export interface PerfSnapshot {
  mode: QualityMode; level: number; budgetMs: number; frozen: boolean
  measuredSeconds: number; slowSeconds: number
  overall: WindowStats
  window: WindowStats
  history: HistoryEntry[]
  contexts: ContextStat[]
  /** Mean of each counter over the slow frames (null until there is a slow frame). */
  slowCounters: Record<string, number> | null
  cause: Cause | null
  failed: Record<number, number>
}

/** The t of a history entry read back from the save: before any session clock, so resolveAfter ignores it and the report says 'earlier session'. */
const EARLIER = -1e6
const RING = 600, NPH = PHASES.length, NCTX = CTX_FIELDS.length, BUCKETS = 300, HB = 32, MAX_KEYS = 12
const LO = Math.log(4), HI = Math.log(250)
const histBucket = (ms: number): number => Math.max(0, Math.min(HB - 1, Math.floor((Math.log(Math.max(ms, 1e-3)) - LO) / (HI - LO) * HB)))
/** q-quantile (0..1) of a log histogram, interpolated inside its bucket. */
function histPct(h: Uint32Array, n: number, q: number): number {
  if (n === 0) return 0
  const target = q * n
  let cum = 0
  for (let b = 0; b < HB; b++) {
    const c = h[b]!
    if (cum + c >= target && c > 0) return Math.exp(LO + (b + (target - cum) / c) / HB * (HI - LO))
    cum += c
  }
  return 250
}
interface Hist { h: Uint32Array; n: number }
const newHist = (): Hist => ({ h: new Uint32Array(HB), n: 0 })

export interface PerfState {
  mode: QualityMode; level: number; budget: number
  t0: number; warmUntil: number; lastChange: number; goodSince: number; nextCheck: number; nextCause: number
  n: number
  rt: Float64Array; rdt: Float32Array; rcpu: Float32Array; rgpu: Float32Array; rflag: Uint8Array; rph: Float32Array; rcx: Float32Array
  sd: Float32Array; sc: Float32Array; sg: Float32Array // scratch for sorting
  measuredMs: number; slowMs: number; longs: number
  overall: Hist; overallSum: number
  keys: Map<string, Hist>
  slowN: number; slowSum: Float64Array
  bucket: number; bN: number; bDt: number; bCx: Float64Array
  nb: number; bdt: Float32Array; bcx: Float32Array
  history: HistoryEntry[]
  failedUntil: Record<number, number>; backoff: Record<number, number>
  trial: { t: number; level: number } | null
  lastKind: 'down' | 'up' | 'revert' | null
  pairs: number[]
  frozen: boolean; reported: boolean
}

export function newPerf(o: PerfOptions): PerfState {
  return {
    mode: o.mode, level: o.level, budget: o.budgetMs,
    t0: -1, warmUntil: 0, lastChange: -Infinity, goodSince: -1, nextCheck: 0, nextCause: 0,
    n: 0,
    rt: new Float64Array(RING), rdt: new Float32Array(RING), rcpu: new Float32Array(RING), rgpu: new Float32Array(RING), rflag: new Uint8Array(RING),
    rph: new Float32Array(RING * NPH), rcx: new Float32Array(RING * NCTX),
    sd: new Float32Array(RING), sc: new Float32Array(RING), sg: new Float32Array(RING),
    measuredMs: 0, slowMs: 0, longs: 0,
    overall: newHist(), overallSum: 0,
    keys: new Map(),
    slowN: 0, slowSum: new Float64Array(NCTX),
    bucket: -1, bN: 0, bDt: 0, bCx: new Float64Array(NCTX),
    nb: 0, bdt: new Float32Array(BUCKETS), bcx: new Float32Array(BUCKETS * NCTX),
    history: (o.history ?? []).map((h) => ({ ...h, t: EARLIER })),
    failedUntil: { ...o.failed }, backoff: {},
    trial: null, lastKind: null, pairs: [],
    frozen: false, reported: false,
  }
}

/** The mode or level was changed from outside (the player picked a quality, a scene loaded): restart the warm-up and the cooldown. */
export function setMode(s: PerfState, mode: QualityMode, level: number, t: number): void {
  s.mode = mode; s.level = level; s.lastChange = t; s.goodSince = -1; s.trial = null
  s.warmUntil = t + TUNING.perf.warmup
}
/** A discontinuity (scene change, load): ignore samples for the warm-up time. */
export function noteDiscontinuity(s: PerfState, t: number): void {
  s.warmUntil = Math.max(s.warmUntil, t + TUNING.perf.warmup); s.goodSince = -1
}

const finalizeBucket = (s: PerfState): void => {
  if (s.bN >= 20) {
    const i = s.nb % BUCKETS
    s.bdt[i] = s.bDt / s.bN
    for (let c = 0; c < NCTX; c++) s.bcx[i * NCTX + c] = s.bCx[c]! / s.bN
    s.nb++
  }
  s.bN = 0; s.bDt = 0; s.bCx.fill(0)
}

/** Adds one frame. Returns an event when the quality level changed or a report became ready (a level event wins when both are due). */
export function feed(s: PerfState, f: FrameSample): PerfEvent | null {
  const P = TUNING.perf
  if (s.t0 < 0) { s.t0 = f.t; s.warmUntil = Math.max(s.warmUntil, f.t + P.warmup); s.nextCheck = f.t + 0.5 }
  const long = f.dt > 250
  const ok = f.measured && !long && f.t >= s.warmUntil
  const i = s.n % RING
  s.n++
  s.rt[i] = f.t; s.rdt[i] = f.dt; s.rcpu[i] = f.cpu; s.rgpu[i] = f.gpu ?? NaN; s.rflag[i] = ok ? 1 : long ? 2 : 0
  for (let p = 0; p < NPH; p++) s.rph[i * NPH + p] = f.phases[PHASES[p]!] ?? 0
  for (let c = 0; c < NCTX; c++) s.rcx[i * NCTX + c] = f.ctx[CTX_FIELDS[c]!]
  if (long) s.longs++
  if (ok) {
    s.measuredMs += f.dt
    if (f.dt > 2 * s.budget) s.longs++
    const b = histBucket(f.dt)
    s.overall.h[b]!++; s.overall.n++; s.overallSum += f.dt
    let k = s.keys.get(f.ctx.key)
    if (!k) {
      if (s.keys.size >= MAX_KEYS + (s.keys.has('other') ? 1 : 0)) {
        for (const [name, h] of s.keys) {
          if (name === 'other') continue
          const o = s.keys.get('other') ?? newHist()
          for (let q = 0; q < HB; q++) o.h[q]! += h.h[q]!
          o.n += h.n; s.keys.delete(name); s.keys.set('other', o)
          break
        }
      }
      k = newHist(); s.keys.set(f.ctx.key, k)
    }
    k.h[b]!++; k.n++
    const slow = f.dt > P.downRatio * s.budget
    if (slow) s.slowN++
    const sec = Math.floor(f.t)
    if (sec !== s.bucket) { finalizeBucket(s); s.bucket = sec }
    s.bN++; s.bDt += f.dt
    for (let c = 0; c < NCTX; c++) { const v = f.ctx[CTX_FIELDS[c]!]; s.bCx[c]! += v; if (slow) s.slowSum[c]! += v }
  }
  if (f.t < s.nextCheck) return null
  s.nextCheck = f.t + 0.5
  return check(s, f.t)
}

/** Fills the scratch arrays with the measured samples in [from, to) (newest to oldest); returns how many, and the summed dt in `gather.ms`. */
let gatherMs = 0, gatherG = 0
function gather(s: PerfState, from: number, to: number): number {
  let c = 0, g = 0
  gatherMs = 0
  for (let k = s.n - 1, lo = Math.max(0, s.n - RING); k >= lo; k--) {
    const i = k % RING
    if (s.rt[i]! < from) break
    if (s.rt[i]! >= to || s.rflag[i] !== 1) continue
    s.sd[c] = s.rdt[i]!; s.sc[c] = s.rcpu[i]!; c++
    gatherMs += s.rdt[i]!
    if (!Number.isNaN(s.rgpu[i]!)) s.sg[g++] = s.rgpu[i]!
  }
  gatherG = g
  return c
}
const q = (a: Float32Array, n: number, p: number): number => { if (n === 0) return 0; a.subarray(0, n).sort(); return a[Math.min(n - 1, Math.max(0, Math.ceil(p * n) - 1))]! }

function check(s: PerfState, t: number): PerfEvent | null {
  const P = TUNING.perf
  const n = gather(s, t - P.downSeconds, Infinity)
  const enough = gatherMs >= 0.8 * P.downSeconds * 1000
  const gN = gatherG
  const p95 = enough ? q(s.sd, n, 0.95) : 0
  const cpu95 = enough ? q(s.sc, n, 0.95) : 0
  const gpu95 = enough && gN >= n * 0.5 ? q(s.sg, gN, 0.95) : 0
  const median = enough ? q(s.sd, n, 0.5) : 0 // (sd is sorted by the p95 call above)
  const slow = enough && p95 > P.downRatio * s.budget
  if (slow) s.slowMs += 500
  resolveAfter(s, t)
  let ev: PerfEvent | null = null
  const auto = s.mode === 'auto' && !s.frozen
  if (auto && slow && s.level < LADDER.length && t - s.lastChange >= P.cooldown) {
    const nl = s.level + 1
    const isRevert = s.trial !== null && t < s.trial.t + P.trialSeconds
    const reason = isRevert ? `${LADDER[nl - 1]!.name} (trial reverted)` : LADDER[nl - 1]!.name
    if (isRevert) {
      const lv = s.trial!.level
      const dur = s.backoff[lv] ?? P.backoffBase
      s.failedUntil[lv] = t + dur
      s.backoff[lv] = Math.min(dur * 2, P.backoffMax)
    }
    if (s.lastKind === 'up') {
      s.pairs.push(t)
      while (s.pairs.length > 0 && t - s.pairs[0]! > 300) s.pairs.shift()
      if (s.pairs.length >= 3) s.frozen = true
    }
    s.trial = null
    ev = change(s, isRevert ? 'revert' : 'down', nl, reason, t, median)
  } else if (auto && s.level > 0) {
    const good = enough && !slow && cpu95 < P.upRatio * s.budget && (gpu95 === 0 || gpu95 < P.upRatio * s.budget)
    if (!good) s.goodSince = -1
    else if (s.goodSince < 0) s.goodSince = t
    if (good && t - s.goodSince >= P.upSeconds && t - s.lastChange >= P.cooldown && (s.failedUntil[s.level - 1] ?? 0) <= t) {
      ev = change(s, 'up', s.level - 1, `${LADDER[s.level - 1]!.name} restored (trial)`, t, median)
      s.trial = { t, level: s.level }
    }
  } else if (!auto || s.level === 0) s.goodSince = -1
  if (ev) return ev
  if (!s.reported && s.measuredMs >= 60000 && s.slowMs >= 20000 && t >= s.nextCause) {
    s.nextCause = t + 5
    const c = likelyCause(s)
    if (c && c.confidence !== 'low') { s.reported = true; return { kind: 'reportReady' } }
  }
  return null
}

function change(s: PerfState, kind: 'down' | 'up' | 'revert', level: number, reason: string, t: number, before: number): PerfEvent {
  s.level = level; s.lastChange = t; s.goodSince = -1; s.lastKind = kind === 'up' ? 'up' : 'down'
  s.history.push({ t, kind, level, reason, before: before > 0 ? before : null, after: null })
  if (s.history.length > 40) s.history.shift()
  return { kind, level, reason }
}

/** Fills in the median frame time 1-4 s after each step once those seconds exist (the natural A/B of the ladder). */
function resolveAfter(s: PerfState, t: number): void {
  for (const h of s.history) {
    if (h.after !== null || t < h.t + 4 || h.t < s.t0) continue
    const n = gather(s, h.t + 1, h.t + 4)
    h.after = gatherMs >= 2500 ? q(s.sd, n, 0.5) : -1
  }
}

/** Stats over the ring (the last 600 samples). Sorts: call a few times a second at most, never per frame. */
export function windowStats(s: PerfState): WindowStats {
  const n = gather(s, -Infinity, Infinity)
  let sum = 0, long = 0
  for (let k = Math.max(0, s.n - RING); k < s.n; k++) {
    const i = k % RING
    if (s.rflag[i] === 2 || (s.rflag[i] === 1 && s.rdt[i]! > 2 * s.budget)) long++
  }
  for (let k = 0; k < n; k++) sum += s.sd[k]!
  const cpuP95 = q(s.sc, n, 0.95)
  return { n, avg: n ? sum / n : 0, p50: q(s.sd, n, 0.5), p95: q(s.sd, n, 0.95), p99: q(s.sd, n, 0.99), long, cpuP95 }
}

const pearson = (x: Float32Array, y: Float32Array, n: number, ystride: number, yoff: number): number => {
  let mx = 0, my = 0
  for (let i = 0; i < n; i++) { mx += x[i]!; my += y[i * ystride + yoff]! }
  mx /= n; my /= n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { const a = x[i]! - mx, b = y[i * ystride + yoff]! - my; sxy += a * b; sxx += a * a; syy += b * b }
  return sxx > 1e-9 && syy > 1e-9 ? sxy / Math.sqrt(sxx * syy) : 0
}

interface Cand { text: string; conf: 0 | 1 | 2; score: number; order: number }
const CONF: Cause['confidence'][] = ['low', 'medium', 'high']

/** The best guess at what makes the frames slow, from evidence already collected (no probing); null while there is nothing to say. */
export function likelyCause(s: PerfState): Cause | null {
  const P = TUNING.perf
  const cands: Cand[] = []
  // (a) ladder steps as A/B tests
  for (const h of s.history) {
    if (h.kind !== 'down' || h.before === null || h.after === null || h.after < 0) continue
    const gain = (h.before - h.after) / h.before
    if (gain >= 0.2) cands.push({ text: `${h.reason} (-${(h.before - h.after).toFixed(1)} ms)`, conf: 2, score: gain, order: 0 })
  }
  // (b) GPU vs CPU, (c) phases: from the ring
  const n = gather(s, -Infinity, Infinity)
  if (n >= 60) {
    const dt50 = q(s.sd, n, 0.5), dt95 = q(s.sd, n, 0.95), cpu50 = q(s.sc, n, 0.5), g50 = gatherG >= n * 0.5 ? q(s.sg, gatherG, 0.5) : -1
    if (dt95 > P.downRatio * s.budget) {
      if (g50 >= 0 && g50 > 0.8 * dt50) cands.push({ text: `GPU-bound (gpu ${g50.toFixed(1)} of ${dt50.toFixed(1)} ms)`, conf: 2, score: g50 / dt50, order: 3 })
      else if (g50 < 0 && cpu50 < 0.5 * dt50) cands.push({ text: 'GPU / pixel-bound (likely resolution, shadows, AO)', conf: 1, score: 1 - cpu50 / dt50, order: 3 })
      else if (cpu50 > 0.85 * dt50) cands.push({ text: `CPU-bound (cpu ${cpu50.toFixed(1)} of ${dt50.toFixed(1)} ms)`, conf: 1, score: cpu50 / dt50, order: 3 })
    }
    const thr = P.downRatio * s.budget
    let ns = 0, nf = 0, cs = 0, cf = 0
    const ps = new Float64Array(NPH), pf = new Float64Array(NPH)
    for (let k = Math.max(0, s.n - RING); k < s.n; k++) {
      const i = k % RING
      if (s.rflag[i] !== 1) continue
      const slow = s.rdt[i]! > thr
      if (slow) { ns++; cs += s.rcpu[i]!; for (let p = 0; p < NPH; p++) ps[p]! += s.rph[i * NPH + p]! }
      else { nf++; cf += s.rcpu[i]!; for (let p = 0; p < NPH; p++) pf[p]! += s.rph[i * NPH + p]! }
    }
    if (ns >= 20 && nf >= 20) {
      const dcpu = cs / ns - cf / nf
      let best = -1, bd = 0
      for (let p = 0; p < NPH; p++) { const d = ps[p]! / ns - pf[p]! / nf; if (d > bd) { bd = d; best = p } }
      if (best >= 0 && dcpu > 0.5 && bd >= 0.4 * dcpu) cands.push({ text: `${PHASES[best]!} phase (+${bd.toFixed(1)} ms on slow frames)`, conf: 1, score: bd / dcpu, order: 2 })
    }
  }
  // (d) correlation of 1 s buckets
  const nb = Math.min(s.nb, BUCKETS)
  if (nb >= 60) {
    for (let c = 0; c < NCTX; c++) {
      const r = pearson(s.bdt, s.bcx, nb, NCTX, c)
      if (r >= 0.4) cands.push({ text: `${CTX_LABEL[CTX_FIELDS[c]!]} (r = ${r.toFixed(2)})`, conf: r >= 0.6 ? 1 : 0, score: r, order: 1 })
    }
  }
  if (cands.length === 0) return null
  cands.sort((a, b) => b.conf - a.conf || b.score - a.score || a.order - b.order)
  const top = cands[0]!
  return { text: top.text, confidence: CONF[top.conf]!, evidence: cands.slice(1).map((c) => `${c.text} [${CONF[c.conf]}]`) }
}

const round = (x: number, d = 1): number => { const m = 10 ** d; return Number.isFinite(x) ? Math.round(x * m) / m : 0 }
const roundStats = (w: WindowStats): WindowStats => ({ n: w.n, avg: round(w.avg), p50: round(w.p50), p95: round(w.p95), p99: round(w.p99), long: w.long, cpuP95: round(w.cpuP95) })

/** Plain JSON for the report and for saving. */
export function snapshot(s: PerfState): PerfSnapshot {
  const t = s.n > 0 ? s.rt[(s.n - 1) % RING]! : 0
  const failed: Record<number, number> = {}
  for (const [k, v] of Object.entries(s.failedUntil)) if (v > t) failed[Number(k)] = Math.round(v - t)
  const contexts: ContextStat[] = []
  for (const [key, h] of s.keys) contexts.push({ key, n: h.n, p50: round(histPct(h.h, h.n, 0.5)), p95: round(histPct(h.h, h.n, 0.95)) })
  return {
    mode: s.mode, level: s.level, budgetMs: s.budget, frozen: s.frozen,
    measuredSeconds: round(s.measuredMs / 1000), slowSeconds: round(s.slowMs / 1000),
    overall: roundStats({ n: s.overall.n, avg: s.overall.n ? s.overallSum / s.overall.n : 0, p50: histPct(s.overall.h, s.overall.n, 0.5), p95: histPct(s.overall.h, s.overall.n, 0.95), p99: histPct(s.overall.h, s.overall.n, 0.99), long: s.longs, cpuP95: 0 }),
    window: roundStats(windowStats(s)),
    history: s.history.slice(-20).map((h) => ({ ...h, t: round(h.t), before: h.before === null ? null : round(h.before), after: h.after === null || h.after < 0 ? null : round(h.after) })),
    contexts,
    slowCounters: s.slowN > 0 ? Object.fromEntries(CTX_FIELDS.map((f, c) => [f, round(s.slowSum[c]! / s.slowN)])) : null,
    cause: likelyCause(s),
    failed,
  }
}

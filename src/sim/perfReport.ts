// The performance report (Q294): plain text. Q615 (Pavel 2026-11-22): LOCAL RUNS ONLY for now, sent to Claude as `perfReport` in a "send to Claude" drop (src/main.ts);
// the published game shows no report row, no toast and no panel (the email link and the DOM panel are gone; a player-facing version is Q616). Pure (no DOM, no network):
// the caller passes the device facts. ASCII only.
import type { PerfSnapshot } from './perf.ts'

export interface DeviceInfo { build: string; date: string; ua: string; gpu: string; screenW: number; screenH: number; dpr: number; touch: boolean }

const ascii = (x: string): string => x.replace(/[^\x20-\x7e]/g, '?')
const ms = (x: number): string => x.toFixed(1)

/** The report as sections in priority order (header first); each section is a list of lines. */
export function reportSections(snap: PerfSnapshot, d: DeviceInfo): string[][] {
  const head = [
    `Shifting Sands performance report`,
    `Build: ${ascii(d.build)}   Date: ${ascii(d.date)}`,
    `Device: ${d.touch ? 'touch' : 'desktop'}, screen ${d.screenW}x${d.screenH} @ ${d.dpr}x, frame budget ${ms(snap.budgetMs)} ms`,
    `GPU: ${ascii(d.gpu) || 'unknown'}`,
    `UA: ${ascii(d.ua).slice(0, 200)}`,
  ]
  const cause = [snap.cause
    ? `Likely cause: ${snap.cause.text} [${snap.cause.confidence}]`
    : 'Likely cause: not enough data']
  if (snap.cause) for (const e of snap.cause.evidence.slice(0, 4)) cause.push(`  also: ${e}`)
  const o = snap.overall
  const overall = [`Frames: ${snap.measuredSeconds} s measured, ${snap.slowSeconds} s slow; avg ${ms(o.avg)} / p95 ${ms(o.p95)} / p99 ${ms(o.p99)} ms, ${o.long} long frames`]
  const hist = [`Quality: mode ${snap.mode}, level ${snap.level}${snap.frozen ? ' (frozen)' : ''}`]
  for (const h of snap.history.slice(-6)) {
    const a = h.before !== null && h.after !== null ? ` (median ${ms(h.before)} -> ${ms(h.after)} ms)` : ''
    hist.push(`  ${h.t < 0 ? 'earlier session' : `t=${Math.round(h.t)}s`} ${h.kind} to ${h.level}: ${ascii(h.reason)}${a}`)
  }
  const places = snap.contexts.filter((c) => c.key !== 'other' && c.n > 0).sort((a, b) => b.p95 - a.p95).slice(0, 4)
  const where = places.length ? ['Slowest places (p50 / p95 ms):', ...places.map((c) => `  ${ascii(c.key)}: ${ms(c.p50)} / ${ms(c.p95)}`)] : []
  const slow = snap.slowCounters ? [`Mean counters while slow: ${Object.entries(snap.slowCounters).map(([k, v]) => `${k} ${v}`).join(', ')}`] : []
  return [head, cause, overall, hist, where, slow].filter((s) => s.length > 0)
}

export function formatReport(snap: PerfSnapshot, d: DeviceInfo): string {
  return reportSections(snap, d).map((s) => s.join('\n')).join('\n\n')
}

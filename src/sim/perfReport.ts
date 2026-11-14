// The performance report (Q294): plain text the player can read in full and send by tapping a mailto: link (or copy). Pure (no DOM, no network):
// the caller passes the device facts. Nothing here sends anything; ASCII only (non-ASCII triples in a mailto: URL).
import type { PerfSnapshot } from './perf.ts'

/** The fw apps' shared forward-only bug address; the +<repo name> part picks the repo (explodorama uses bugs-k7q4+explodorama@fuzzyworld.net, see its decisions.md 2026-10-26). */
export const REPORT_TO = 'bugs-k7q4+shifting-sands@fuzzyworld.net'
const SUBJECT = 'Shifting Sands performance report'
const NOTE = '[truncated: use Copy report for the full text]'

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

const urlFor = (body: string): string => `mailto:${REPORT_TO}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(body)}`

/** A mailto: link for the report text, at most maxUrl characters: whole sections are dropped from the end (sections are separated by a blank line), then the last kept line is cut; a note says so. */
export function mailtoFor(text: string, maxUrl = 1900): { url: string; truncated: boolean } {
  const full = urlFor(text)
  if (full.length <= maxUrl) return { url: full, truncated: false }
  const sections = text.split('\n\n')
  for (let k = sections.length - 1; k >= 1; k--) {
    const url = urlFor(`${sections.slice(0, k).join('\n\n')}\n\n${NOTE}`)
    if (url.length <= maxUrl) return { url, truncated: true }
  }
  const lines = sections[0]!.split('\n')
  while (lines.length > 1 && urlFor(`${lines.join('\n')}\n${NOTE}`).length > maxUrl) lines.pop()
  let body = lines.join('\n')
  while (body.length > 0 && urlFor(`${body}\n${NOTE}`).length > maxUrl) body = body.slice(0, Math.floor(body.length * 0.9))
  return { url: urlFor(`${body}\n${NOTE}`), truncated: true }
}

// The performance report text and its mailto: link (Q294, src/sim/perfReport.ts).
import { describe, expect, it } from 'vitest'
import { REPORT_TO, formatReport, mailtoFor, reportSections } from '../src/sim/perfReport.ts'
import type { DeviceInfo } from '../src/sim/perfReport.ts'
import type { PerfSnapshot } from '../src/sim/perf.ts'

const stats = { n: 3000, avg: 31.2, p50: 30, p95: 41.2, p99: 66.4, long: 12, cpuP95: 6.3 }
const snap = (over: Partial<PerfSnapshot> = {}): PerfSnapshot => ({
  mode: 'auto', level: 3, budgetMs: 33.3, frozen: false, measuredSeconds: 95, slowSeconds: 40,
  overall: stats, window: stats,
  history: [1, 2, 3, 4, 5, 6, 7].map((i) => ({ t: i * 10, kind: 'down' as const, level: i, reason: 'AO off', before: 40, after: 30 })),
  contexts: Array.from({ length: 12 }, (_, i) => ({ key: `green/day/village-number-${i}`, n: 500, p50: 20 + i, p95: 30 + i })),
  slowCounters: { chunks: 49, propTiles: 30, chars: 24, lights: 6, torches: 8, particles: 300, ships: 9, draws: 900 },
  cause: { text: 'GPU / pixel-bound (likely resolution, shadows, AO)', confidence: 'medium', evidence: ['characters (r = 0.45) [low]'] },
  failed: {},
  ...over,
})
const dev = (ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15'): DeviceInfo => ({ build: 'abc1234', date: '2026-11-14T10:00:00Z', ua, gpu: 'Apple GPU', screenW: 390, screenH: 844, dpr: 3, touch: true })

describe('performance report', () => {
  it('lists the sections in priority order with the header first', () => {
    const text = formatReport(snap(), dev())
    const parts = text.split('\n\n')
    expect(parts[0]).toContain('Build: abc1234')
    expect(parts[0]).toContain('Apple GPU')
    expect(parts[0]).toContain('390x844 @ 3x')
    expect(parts[1]).toContain('Likely cause: GPU / pixel-bound')
    expect(parts[2]).toContain('p95 41.2')
    expect(parts[3]).toContain('level 3')
    expect(parts[3]!.split('\n').length).toBe(1 + 6) // history is the last 6 entries
    expect(parts[4]).toContain('Slowest places')
    expect(parts[4]!.split('\n').length).toBe(1 + 4)
    expect(parts[5]).toContain('chars 24')
    expect(text).toMatch(/^[\x20-\x7e\n]*$/)
  })
  it('says so when there is no cause yet', () => {
    expect(formatReport(snap({ cause: null, slowCounters: null, contexts: [] }), dev())).toContain('Likely cause: not enough data')
    expect(reportSections(snap({ cause: null, slowCounters: null, contexts: [] }), dev()).length).toBe(4)
  })
  it('a short report is sent whole; the link goes to the shared bug address', () => {
    const text = formatReport(snap({ history: [], contexts: [], slowCounters: null }), dev())
    const m = mailtoFor(text, 5000)
    expect(m.truncated).toBe(false)
    expect(m.url.startsWith(`mailto:${REPORT_TO}?subject=`)).toBe(true)
    expect(REPORT_TO).toBe('bugs-k7q4+shifting-sands@fuzzyworld.net')
    expect(decodeURIComponent(m.url.split('&body=')[1]!)).toBe(text)
  })
  it('worst case (12 context keys, a very long user agent): the URL stays within 1900 characters, the header is kept, and a truncation note says so', () => {
    const text = formatReport(snap(), dev('Mozilla/5.0 (X11; Linux x86_64; rv:1) ' + 'Gecko/20100101 Firefox/130.0 (very long) '.repeat(40)))
    const m = mailtoFor(text)
    expect(m.url.length).toBeLessThanOrEqual(1900)
    expect(m.truncated).toBe(true)
    const body = decodeURIComponent(m.url.split('&body=')[1]!)
    expect(body.startsWith('Shifting Sands performance report\nBuild: abc1234')).toBe(true)
    expect(body).toContain('GPU: Apple GPU')
    expect(body.endsWith('[truncated: use Copy report for the full text]')).toBe(true)
    expect(body.length).toBeLessThan(text.length)
  })
  it('even a header alone that is too long is cut to fit', () => {
    const m = mailtoFor('x'.repeat(5000) + '\ny'.repeat(10), 300)
    expect(m.url.length).toBeLessThanOrEqual(300)
    expect(m.truncated).toBe(true)
  })
})

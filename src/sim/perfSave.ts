// What the performance monitor remembers between sessions (Q294): the quality level it had reached, the levels a failed step-up barred (seconds remaining) and the last
// quality changes. Pure encode / decode (the localStorage calls are in src/mapStore.ts). Anything malformed decodes to undefined (a fresh start at level 0).
import { LADDER } from './quality.ts'
import type { HistoryEntry } from './perf.ts'

export const PERF_STORAGE_KEY = 'shift.perf.v1'
export interface PerfSave { level: number; failed: Record<number, number>; history: HistoryEntry[] }

export function encodePerfSave(s: PerfSave): string {
  return JSON.stringify({ level: s.level, failed: s.failed, history: s.history.slice(-20) })
}

export function decodePerfSave(raw: string | null): PerfSave | undefined {
  if (!raw) return undefined
  try {
    const o = JSON.parse(raw) as { level?: unknown; failed?: unknown; history?: unknown }
    if (typeof o.level !== 'number' || !Number.isInteger(o.level) || o.level < 0 || o.level > LADDER.length) return undefined
    const failed: Record<number, number> = {}
    if (o.failed && typeof o.failed === 'object') for (const [k, v] of Object.entries(o.failed)) if (Number.isInteger(Number(k)) && typeof v === 'number' && Number.isFinite(v) && v > 0) failed[Number(k)] = v
    const history = Array.isArray(o.history) ? (o.history as HistoryEntry[]).filter((h) => h && typeof h.t === 'number' && typeof h.level === 'number' && typeof h.reason === 'string').slice(-20) : []
    return { level: o.level, failed, history }
  } catch {
    return undefined
  }
}

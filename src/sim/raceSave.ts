// The saved races of a world seed (Q239): the course records (best medal, finishes and the best time per vessel) and the race requests taken on (src/sim/raceRequests.ts RaceBook). A race IN PROGRESS is never saved (a reload loses it). Pure: no engine, no DOM;
// src/mapStore.ts keeps the text under `racesKey`. Format: {v:1, c:[[village, medal, runs, [best ms per VESSELS index or -1]]], q:[[giver, village, medal, state index]], s?:[[village, [splits in ms per VESSELS index, or null]]]} (`s`, Q239 slice 2: the best run's split times per course and vessel, optional: a save without it decodes as no splits). Bad rows are dropped one by one, numbers are clamped; anything unreadable is an empty book.
import { emptyRaceBook, type RaceBook, type RaceRequest } from './raceRequests.ts'
import type { CourseRecord, Medal } from './raceRule.ts'
import { VESSELS, type Vessel } from './vessel.ts'

export const racesKey = (seed: number): string => `shifting-sands:races:v1:seed${seed}`

const STATES: readonly RaceRequest['state'][] = ['accepted', 'won', 'paid']
/** The most villages / requests read back (a save of a bigger world is cut). */
const MAX_ROWS = 400
/** The slowest best time kept (ms: ten minutes). */
const MAX_MS = 600_000
/** The most splits kept for one run (a course has at most 6 marks and a finish; a bigger list is dropped). */
const MAX_SPLITS = 12

export function encodeRaces(b: RaceBook): string {
  const c = Object.entries(b.records).map(([vi, r]) => [Number(vi), r.medal, r.runs, VESSELS.map((v: Vessel) => (r.best[v] !== undefined ? Math.round(r.best[v]! * 1000) : -1))])
  const q = b.requests.map((r) => [r.giver, r.vi, r.medal, STATES.indexOf(r.state)])
  const sp = Object.entries(b.splits ?? {}).map(([vi, r]) => [Number(vi), VESSELS.map((v: Vessel) => (r[v] ? r[v]!.map((t) => Math.round(t * 1000)) : null))])
  return JSON.stringify(sp.length ? { v: 1, c, q, s: sp } : { v: 1, c, q })
}

const int = (n: unknown, lo: number, hi: number): number | undefined => (typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : undefined)

/** A saved book; an empty one for anything missing, malformed or of another version. Rows naming a village outside 0..villages-1 are dropped (`villages` = the world's count; omit to keep any). */
export function decodeRaces(text: string | null | undefined, villages = 1e6): RaceBook {
  if (!text) return emptyRaceBook()
  try {
    const o = JSON.parse(text) as { v?: unknown; c?: unknown; q?: unknown; s?: unknown }
    if (!o || o.v !== 1) return emptyRaceBook()
    const book = emptyRaceBook()
    if (Array.isArray(o.c)) for (const r of o.c.slice(0, MAX_ROWS)) {
      if (!Array.isArray(r) || r.length !== 4 || !Array.isArray(r[3])) continue
      const vi = int(r[0], 0, villages - 1), medal = int(r[1], 0, 3), runs = int(r[2], 0, 1e6)
      if (vi === undefined || medal === undefined || runs === undefined || book.records[vi]) continue
      const best: CourseRecord['best'] = {}
      VESSELS.forEach((v, i) => { const ms = int((r[3] as unknown[])[i], 1, MAX_MS); if (ms !== undefined) best[v] = ms / 1000 })
      book.records[vi] = { medal: medal as Medal, runs, best }
    }
    if (Array.isArray(o.q)) for (const r of o.q.slice(0, MAX_ROWS)) {
      if (!Array.isArray(r) || r.length !== 4) continue
      const giver = typeof r[0] === 'string' && /^[a-z]{1,12}:[A-Za-z0-9_-]{1,24}$/.test(r[0]) ? r[0] : undefined, vi = int(r[1], 0, villages - 1), medal = int(r[2], 1, 3), st = int(r[3], 0, STATES.length - 1)
      if (!giver || vi === undefined || medal === undefined || st === undefined) continue
      if (book.requests.some((x) => x.giver === giver && x.vi === vi && x.medal === medal)) continue
      book.requests.push({ giver, vi, medal: medal as Medal, state: STATES[st]! })
    }
    if (Array.isArray(o.s)) for (const r of o.s.slice(0, MAX_ROWS)) {
      if (!Array.isArray(r) || r.length !== 2 || !Array.isArray(r[1])) continue
      const vi = int(r[0], 0, villages - 1)
      if (vi === undefined || book.splits?.[vi]) continue
      const row: Partial<Record<Vessel, number[]>> = {}
      VESSELS.forEach((v, i) => {
        const a = (r[1] as unknown[])[i]
        if (!Array.isArray(a) || a.length < 1 || a.length > MAX_SPLITS) return
        const ms = a.map((t) => int(t, 0, MAX_MS))
        if (ms.some((t, j) => t === undefined || (j > 0 && t < (ms[j - 1] as number)))) return // (a split that is not a number, or goes back in time: the whole run's splits are dropped)
        row[v] = (ms as number[]).map((t) => t / 1000)
      })
      if (Object.keys(row).length) book.splits = { ...book.splits, [vi]: row }
    }
    return book
  } catch {
    return emptyRaceBook()
  }
}

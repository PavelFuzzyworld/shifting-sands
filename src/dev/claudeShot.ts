// Q609 (Pavel 2026-11-22): "send to Claude": in a LOCAL run (npm run dev) one press (F8, or on a pad: L1 held + Share; Q614) saves the game picture and the
// game state into screenshots/inbox/ (the dev server's /__claude endpoints, tools/claudeInbox.ts); `?restore=<stem>` loads such a state back (src/dev/claudeRestore.ts).
// This file is the pure part (names, the state record, the restore plan): no engine, no DOM, tested in test/claudeShot.test.ts. Never in a build: every caller sits behind
// import.meta.env.DEV, so the bundler drops it.

/** A drop's file name without its extension: the local date and time it was taken, YYYY-MM-DD-HHMMSS, and -2, -3, ... when that second is taken already (dated names, Q522). */
export const STEM = /^\d{4}-\d{2}-\d{2}-\d{6}(-\d{1,3})?$/
export const isStem = (s: string): boolean => STEM.test(s)

/** The stem for a picture taken at `d` (local time). */
export function shotStem(d: Date): string {
  const p = (n: number, w = 2): string => String(n).padStart(w, '0')
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** `stem`, or `stem-2`, `stem-3`, ... : the first that `taken` says is free. */
export function uniqueStem(stem: string, taken: (s: string) => boolean): string {
  if (!taken(stem)) return stem
  for (let i = 2; i < 1000; i++) if (!taken(`${stem}-${i}`)) return `${stem}-${i}`
  throw new Error(`claudeShot: no free name for ${stem}`)
}

/** The pad's send chord (Q614, Pavel 2026-11-22; was L2 + R2 + Share in Q609): L1 held and Share (View / Minus) pressed this tick. */
export const padSend = (l1Held: boolean, sharePressed: boolean): boolean => l1Held && sharePressed
/** The chord's Share press does nothing else: it is taken out of this tick's pressed controls (no map). */
export function consumeSendPress(pressed: Set<string>): void {
  pressed.delete('mapAlt')
}

/** What the game knows when the picture is taken (filled in by src/main.ts). */
export interface ShotGame {
  seed: number
  scene?: string
  vessel: string
  ship: { x: number; z: number; heading: number; speed: number }
  dayTime: number
  /** The control mode of the last tick (src/input/controlMode.ts: play, debug, map, menu, quests, dock, talk, battle, cinematic, title, report). */
  mode: string
  /** Which screens are up. */
  screens: Record<string, boolean | string>
  /** Q614: what the old debug info text showed (chunks, lights, dust / fog, camera, perf, jumps, trains, animals, audio, rumble, steer), one line each. */
  debug?: string[]
}

/** The record saved next to the picture (<stem>.json). Version 1. */
export interface ShotState {
  v: 1
  /** ISO time the picture was taken. */
  taken: string
  /** The page address, with its query (the seed, a scene, ...). */
  href: string
  version: string
  build: string
  /** Pavel's one-line note (keyboard only; empty without one). */
  note: string
  game: ShotGame
  /** Every localStorage key and value of the page (the saves): what ?restore= puts back. */
  saves: Record<string, string>
  /** Q615: the whole performance report text, when the drop came from the pause menu's Send performance report row. */
  perfReport?: string
}

/** Every key and value of a Storage-like object (localStorage). A key that cannot be read is skipped. */
export function savesOf(st: { length: number; key(i: number): string | null; getItem(k: string): string | null }): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < st.length; i++) {
    const k = st.key(i)
    if (k === null) continue
    const v = st.getItem(k)
    if (v !== null) out[k] = v
  }
  return out
}

export function shotState(o: { taken: Date; href: string; version: string; build: string; note?: string; game: ShotGame; saves: Record<string, string>; perfReport?: string }): ShotState {
  return { v: 1, taken: o.taken.toISOString(), href: o.href, version: o.version, build: o.build, note: (o.note ?? '').trim().slice(0, 500), game: o.game, saves: o.saves, ...(o.perfReport !== undefined ? { perfReport: o.perfReport } : {}) }
}

/** The stem in `?restore=<stem>`, or undefined (none, or not a drop name: nothing but digits and dashes is ever fetched). */
export function restoreStem(search: string): string | undefined {
  const s = new URLSearchParams(search).get('restore')
  return s !== null && isStem(s) ? s : undefined
}

/** `href` without its `restore` parameter (a state taken on a restored page must not restore again). */
export function withoutRestore(href: string): string {
  const u = new URL(href)
  u.searchParams.delete('restore')
  return u.toString()
}

/** What a restore does: the saves to write (after clearing the page's storage) and the address to load. Throws on a record that is not a version-1 state. */
export function restorePlan(json: unknown, origin: string): { saves: Record<string, string>; href: string } {
  const s = json as Partial<ShotState> | null
  if (!s || s.v !== 1 || typeof s.href !== 'string' || !s.saves || typeof s.saves !== 'object') throw new Error('claudeShot: not a version-1 shot state')
  const saves: Record<string, string> = {}
  for (const [k, v] of Object.entries(s.saves)) if (typeof v === 'string') saves[k] = v
  // the same page on THIS dev server (the port may differ from the one the picture was taken on)
  const from = new URL(s.href), here = new URL(origin)
  if (from.protocol !== 'http:' && from.protocol !== 'https:') throw new Error('claudeShot: the saved address is not http(s)')
  from.protocol = here.protocol
  from.host = here.host
  return { saves, href: withoutRestore(from.toString()) }
}

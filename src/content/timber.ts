// The words of cutting timber from felled trees and picking up lumber logs (src/sim/logs.ts) (Q304, Q473).
// THE WORDS ARE IN src/content/text/en/timber.yaml (Q776); this file holds the ids and the fill helpers. `{gain}` (loads just taken aboard) and `{n}` (loads aboard now) are filled by `timberText`. A tree that falls with no room for its timber drops a log you can SEE, and (Pavel 2026-11-20) says so: `left` / `leftMany`.
// Q492 (Pavel, 2026-11-20): "+1 lumber (4)", the gain first and the new count at the end ("Timber aboard: 4 of 4" read like a fixed maximum); `gotFull` when that load filled the hold, so the player knows why the next log stays on the ground.
import EN from './text/en.gen.ts'
import { withCoin } from './money.ts'
export type TimberTextId = 'got' | 'gotFull' | 'left' | 'leftMany'

export const TIMBER_TEXT: Record<TimberTextId, string> = EN.timber

export const timberText = (id: TimberTextId, v: { gain?: number; n?: number } = {}): string => withCoin(TIMBER_TEXT[id]).replaceAll('{gain}', String(v.gain ?? 0)).replaceAll('{n}', String(v.n ?? 0))
/** The toast after `gain` loads came aboard, the hold now holding `n` of at most `cap` (Q492). */
export const timberGot = (gain: number, n: number, cap: number): string => timberText(n >= cap ? 'gotFull' : 'got', { gain, n })
/** The toast when `dropped` felled trees found no room aboard (Pavel 2026-11-20: a felled tree must say why it was not taken). */
export const timberLeft = (dropped: number): string => (dropped === 1 ? timberText('left') : timberText('leftMany', { gain: dropped }))

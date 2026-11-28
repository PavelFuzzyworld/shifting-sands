// Q350: the second layer of a piece for the live crossfade (src/audio/midiLayers.ts): every note channel's events repeated on a free channel, same times, never the drum channel.
import { describe, expect, it } from 'vitest'
import { layerMidi } from '../src/audio/midiLayers.ts'

const be32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
/** A format-1 file with the given tracks (each a byte list). */
const smf = (...tracks: number[][]): ArrayBuffer => Uint8Array.from([0x4d, 0x54, 0x68, 0x64, ...be32(6), 0, 1, 0, tracks.length, 0x01, 0xe0, ...tracks.flatMap((t) => [0x4d, 0x54, 0x72, 0x6b, ...be32(t.length), ...t])]).buffer
const END = [0, 0xff, 0x2f, 0]
/** The channel events of a file as [tick, status byte, data...] (running status handled), and its track count. */
function events(buf: ArrayBuffer): { tracks: number; ev: number[][]; other: number[][] } {
  const d = new Uint8Array(buf), ev: number[][] = [], other: number[][] = [] // (other: the meta and sysex events as [tick, raw bytes...])
  let i = 14, tracks = 0
  while (i < d.length) {
    const len = ((d[i + 4]! << 24) | (d[i + 5]! << 16) | (d[i + 6]! << 8) | d[i + 7]!) >>> 0
    let j = i + 8; const end = j + len; let tick = 0, st = 0; tracks++
    while (j < end) {
      let v = 0, c: number
      do { c = d[j++]!; v = (v << 7) | (c & 127) } while (c & 128)
      tick += v
      if (d[j] === 0xff || d[j] === 0xf0 || d[j] === 0xf7) { const j0 = j; j += d[j] === 0xff ? 2 : 1; let l = 0; do { c = d[j++]!; l = (l << 7) | (c & 127) } while (c & 128); j += l; other.push([tick, ...d.subarray(j0, j)]); st = 0; continue }
      if (d[j]! & 0x80) st = d[j++]!
      const n = (st & 0xf0) === 0xc0 ? 1 : 2
      ev.push([tick, st, ...d.subarray(j, j + n)]); j += n
    }
    i = end
  }
  return { tracks, ev, other }
}

describe('layerMidi', () => {
  it('repeats each note channel on a free channel right after the original, same time, and never on the drum channel', () => {
    // channel 0 and channel 1 notes (running status on the second note-off), a program change on 0, a controller on 1
    const t = [0, 0xc0, 0, 0, 0x90, 60, 90, 0, 0xb1, 7, 100, 0, 0x91, 64, 80, 96, 0x80, 60, 0, 0, 0x81, 64, 0, ...END]
    const r = layerMidi(smf(t))
    expect(r.a).toEqual([0, 1])
    expect(r.b).toEqual([2, 3]) // (the first free channels; 9 is never used)
    const { ev, tracks } = events(r.bytes)
    expect(tracks).toBe(1)
    const orig = events(smf(t)).ev
    expect(ev.filter((e) => (e[1]! & 15) < 2)).toEqual(orig) // (the originals are untouched, in order)
    const dup = ev.filter((e) => (e[1]! & 15) >= 2)
    expect(dup).toEqual(orig.map((e) => [e[0], (e[1]! & 0xf0) | ((e[1]! & 15) + 2), ...e.slice(2)])) // (every event of a note channel once more, same tick)
  })
  it('sysex and meta events pass through exactly once, unchanged and at their time, and running status after a meta event survives', () => {
    // tempo (meta) at 0, a GM-reset sysex, note on ch 0, a meta text event, then a note-on with RUNNING status after it is not legal (meta cancels it): the next event carries its own status
    const t = [0, 0xff, 0x51, 3, 7, 0xa1, 0x20, 0, 0xf0, 5, 0x7e, 0x7f, 9, 1, 0xf7, 0, 0x90, 60, 90, 48, 0xff, 0x01, 2, 0x68, 0x69, 0, 0x90, 62, 80, 10, 62, 0, 48, 0x80, 60, 0, ...END]
    const r = layerMidi(smf(t))
    expect(r.a).toEqual([0]); expect(r.b).toEqual([1])
    const before = events(smf(t)), after = events(r.bytes)
    expect(after.other).toEqual(before.other) // (tempo, sysex, text and end-of-track: each once, same bytes, same ticks)
    expect(after.other.filter((e) => e[1] === 0xf0)).toHaveLength(1)
    expect(after.other.filter((e) => e[1] === 0xff && e[2] === 0x51)).toHaveLength(1)
    expect(after.ev.filter((e) => (e[1]! & 15) === 0)).toEqual(before.ev) // (the originals, running status expanded)
    expect(after.ev.filter((e) => (e[1]! & 15) === 1).map((e) => [e[0], e[1]! & 0xf0, ...e.slice(2)])).toEqual(before.ev.map((e) => [e[0], e[1]! & 0xf0, ...e.slice(2)])) // (and one copy of each on channel 1)
    // the running-status note-on "10, 62, 0" is a note-on of velocity 0 in the original; the copy has the full status byte
    expect(after.ev.filter((e) => e[1] === 0x91 && e[2] === 62 && e[3] === 0)).toHaveLength(1)
  })
  it('skips channel 9 when it picks free channels, and leaves a drum channel alone', () => {
    const notes = (ch: number): number[] => [0, 0x90 | ch, 60, 90, 10, 0x80 | ch, 60, 0]
    const r = layerMidi(smf([...[1, 2, 3, 4, 5, 6].flatMap((c) => notes(c)), ...notes(9), ...END]))
    expect(r.a).toEqual([1, 2, 3, 4, 5, 6])
    expect(r.b).toEqual([0, 7, 8, 10, 11, 12]) // (free: 0, 7, 8, 10 ..; the drum channel 9 is neither copied nor used)
    expect(events(r.bytes).ev.filter((e) => (e[1]! & 15) === 9)).toHaveLength(2) // (the drums once, as they were)
  })
  it('a file that cannot be layered comes back as it was: garbage, no notes, too few free channels', () => {
    const junk = new Uint8Array([1, 2, 3]).buffer
    expect(layerMidi(junk)).toEqual({ bytes: junk, a: [], b: [] })
    const none = smf([0, 0xff, 0x51, 3, 7, 0xa1, 0x20, ...END])
    expect(layerMidi(none).b).toEqual([])
    const all = (c: number): number[] => [0, 0x90 | c, 60, 90]
    const full = smf([...[0, 1, 2, 3, 4, 5, 6, 7].flatMap(all), ...END]) // (8 note channels need 8 more: 15 non-drum channels are not enough)
    expect(layerMidi(full).b).toEqual([])
    const trunc = smf([0, 0x90, 60]) // (a note without its velocity)
    expect(layerMidi(trunc).b).toEqual([])
  })
  it('works on the real pieces: the same events twice, the file still starts with MThd and has the same track count', async () => {
    const { readFileSync } = await import('node:fs')
    for (const s of ['reverie', 'schubert-impromptu-d899-3', 'gottschalk-dying-swan']) {
      const f = readFileSync(`public/assets/music/${s}.mid`), ab = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength)
      const r = layerMidi(ab), a = events(ab), b = events(r.bytes)
      expect(r.b.length).toBe(r.a.length); expect(r.a.length).toBeGreaterThan(0)
      expect(b.tracks).toBe(a.tracks)
      const notes = (e: number[][]): number => e.filter((x) => (x[1]! & 0xf0) === 0x90).length
      expect(notes(b.ev)).toBe(2 * notes(a.ev))
    }
  })
})

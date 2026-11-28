// Q350 regional music (Pavel, 2026-11-27): the live synth crossfades between two instruments of the SAME piece by playing the piece TWICE at once, on two channel sets, and fading one set in while the other fades out (src/audio/liveMusic.ts).
// This is the pure half: it rewrites a Standard MIDI File so that every note channel's events appear a second time on a free channel (c -> a free channel, never the drum channel 9), right after the original event with the same
// time, so the two layers are note for note, controller for controller identical and sample-aligned by construction. Pure (bytes in, bytes out): tested without a browser (test/midiLayers.test.ts). Sysex and meta events pass through
// once, unchanged; every channel event is written with its full status byte (no running status). Not in the main bundle: only liveMusic.ts's lazy chunk imports it.

export interface MidiLayers {
  /** The file to play: the original with the second layer added (the very input when it could not be layered). */
  bytes: ArrayBuffer
  /** The note channels of layer A (the file's own channels, 0..15, never 9). Empty too when the file could not be layered (see `b`). */
  a: number[]
  /** `b[i]` is the channel layer B plays `a[i]`'s events on. Empty when the file could not be layered (unparseable, no note channel, or too few free channels for a second set): then `a` is empty as well and there is one layer only. */
  b: number[]
}

const DRUMS = 9

/** Reads a variable-length quantity at `i`; returns [value, next index]. */
function vlq(d: Uint8Array, i: number): [number, number] {
  let v = 0
  for (let k = 0; k < 4; k++) {
    if (i >= d.length) throw new Error('midi: truncated')
    const c = d[i++]!
    v = (v << 7) | (c & 0x7f)
    if (!(c & 0x80)) return [v, i]
  }
  throw new Error('midi: bad variable-length number')
}
const writeVlq = (out: number[], v: number): void => {
  const parts = [v & 0x7f]
  while ((v >>= 7) > 0) parts.unshift((v & 0x7f) | 0x80)
  out.push(...parts)
}
const u32 = (d: Uint8Array, i: number): number => ((d[i]! << 24) | (d[i + 1]! << 16) | (d[i + 2]! << 8) | d[i + 3]!) >>> 0

interface Ev { delta: number; raw: number[]; channel: number; note: boolean } // (channel -1: meta / sysex)

/** The events of one track chunk's data. */
function readTrack(d: Uint8Array): Ev[] {
  const evs: Ev[] = []
  let i = 0, status = 0
  while (i < d.length) {
    let delta: number
    ;[delta, i] = vlq(d, i)
    let b = d[i]!
    if (b === 0xff) { // meta: FF type len data
      const [len, j] = vlq(d, i + 2)
      evs.push({ delta, raw: Array.from(d.subarray(i, j + len)), channel: -1, note: false })
      i = j + len; status = 0
    } else if (b === 0xf0 || b === 0xf7) { // sysex: F0 len data
      const [len, j] = vlq(d, i + 1)
      evs.push({ delta, raw: Array.from(d.subarray(i, j + len)), channel: -1, note: false })
      i = j + len; status = 0
    } else {
      if (b & 0x80) { status = b; i++ } else if (!status) throw new Error('midi: data byte without a status')
      b = status
      const n = (b & 0xf0) === 0xc0 || (b & 0xf0) === 0xd0 ? 1 : 2
      if (i + n > d.length) throw new Error('midi: truncated')
      const raw = [b, ...d.subarray(i, i + n)]
      i += n
      const kind = b & 0xf0
      evs.push({ delta, raw, channel: b & 15, note: kind === 0x90 || kind === 0x80 })
    }
  }
  return evs
}

/** Adds the second layer to the file (see the header). Never throws: a file this cannot read or layer comes back as it was with an empty `b`. */
export function layerMidi(binary: ArrayBuffer): MidiLayers {
  const plain: MidiLayers = { bytes: binary, a: [], b: [] }
  try {
    const d = new Uint8Array(binary)
    if (d.length < 14 || u32(d, 0) !== 0x4d546864) return plain // 'MThd'
    const headLen = u32(d, 4)
    let i = 8 + headLen
    const tracks: Ev[][] = []
    while (i + 8 <= d.length) {
      const len = u32(d, i + 4), end = i + 8 + len
      if (end > d.length) return plain
      if (u32(d, i) === 0x4d54726b) tracks.push(readTrack(d.subarray(i + 8, end))) // 'MTrk' (other chunk kinds are skipped)
      i = end
    }
    const used = new Set<number>()
    for (const t of tracks) for (const e of t) if (e.note && e.channel !== DRUMS) used.add(e.channel)
    const a = [...used].sort((x, y) => x - y)
    if (!a.length) return plain
    const free: number[] = []
    for (let c = 0; c < 16; c++) if (c !== DRUMS && !used.has(c) && !tracks.some((t) => t.some((e) => e.channel === c))) free.push(c)
    if (free.length < a.length) return plain // (no room for a second set: one layer, the instrument just switches)
    const map = new Map<number, number>(a.map((c, k) => [c, free[k]!]))
    const chunks: Uint8Array[] = [d.subarray(0, 8 + headLen)]
    for (const t of tracks) {
      const body: number[] = []
      for (const e of t) {
        writeVlq(body, e.delta)
        for (const x of e.raw) body.push(x) // (a loop, not a spread: a long sysex must not overflow the call stack)
        const to = map.get(e.channel)
        if (to !== undefined) { writeVlq(body, 0); body.push((e.raw[0]! & 0xf0) | to); for (let k = 1; k < e.raw.length; k++) body.push(e.raw[k]!) }
      }
      const n = body.length
      chunks.push(Uint8Array.of(0x4d, 0x54, 0x72, 0x6b, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255), Uint8Array.from(body))
    }
    const bytes = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
    let o = 0
    for (const c of chunks) { bytes.set(c, o); o += c.length }
    return { bytes: bytes.buffer, a, b: a.map((c) => map.get(c)!) }
  } catch { return plain }
}

// Q350: a MIDI file with every melodic channel forced to one General MIDI program (the drum channel 9 is left alone), for tools/music/render-area.sh: the area versions of a piece are the same notes on another instrument.
// Usage: node tools/music/force-program.mjs in.mid out.mid program      (program 0-127, e.g. 46 harp, 52 choir, 73 flute, 68 oboe)
// The file's own program changes are rewritten, and a channel without one gets a program change at tick 0. Needs spessasynth_core (comes with spessasynth_lib).
import { readFileSync, writeFileSync } from 'node:fs';
import { BasicMIDI, MIDIMessage } from 'spessasynth_core';
const [, , inp, out, prog] = process.argv;
if (!inp || !out || prog === undefined) { console.error('usage: node tools/music/force-program.mjs in.mid out.mid program'); process.exit(1); }
const p = Number(prog);
const raw = readFileSync(inp), midi = BasicMIDI.fromArrayBuffer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const used = new Set();
for (const t of midi.tracks) for (const e of t.events) {
  const kind = e.statusByte & 0xf0, ch = e.statusByte & 15;
  if (ch === 9 || e.statusByte >= 0xf0) continue;
  if (kind === 0x90) used.add(ch);
  if (kind === 0xc0) e.data[0] = p;
}
for (const ch of used) { // (a program change at the start of the first track that has this channel)
  const t = midi.tracks.find((tr) => tr.channels.has(ch)) ?? midi.tracks[0];
  t.addEvents(0, new MIDIMessage(0, 0xc0 | ch, Uint8Array.of(p)));
}
midi.flush();
writeFileSync(out, new Uint8Array(midi.writeMIDI()));
console.log('program', p, 'on channels', [...used].join(','));

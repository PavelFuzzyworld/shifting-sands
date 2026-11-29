// Q774: a MIDI file with its tempo set to `bpm` quarter notes per minute (every tempo event rewritten, one added at tick 0 when the file has none), for a Mutopia MIDI that has no real tempo
// (LilyPond writes quarter = 60 when the score has none). Usage: node tools/music/set-tempo.mjs in.mid out.mid bpm      Needs spessasynth_core (comes with spessasynth_lib).
import { readFileSync, writeFileSync } from 'node:fs';
import { BasicMIDI, MIDIMessage } from 'spessasynth_core';
const [, , inp, out, bpm] = process.argv;
if (!inp || !out || !bpm) { console.error('usage: node tools/music/set-tempo.mjs in.mid out.mid bpm'); process.exit(1); }
const us = Math.round(60_000_000 / Number(bpm)), data = Uint8Array.of((us >> 16) & 255, (us >> 8) & 255, us & 255);
const raw = readFileSync(inp), midi = BasicMIDI.fromArrayBuffer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
let n = 0;
for (const t of midi.tracks) for (const e of t.events) if (e.statusByte === 0x51) { e.data = data.slice(); n++ }
if (!n) midi.tracks[0].addEvents(0, new MIDIMessage(0, 0x51, data.slice()));
midi.flush();
writeFileSync(out, new Uint8Array(midi.writeMIDI()));
const back = BasicMIDI.fromArrayBuffer(readFileSync(out).buffer.slice(0));
console.log(`tempo ${bpm} bpm (${n} event(s) rewritten), duration ${back.duration.toFixed(1)} s`);

// Q350 (Pavel, 2026-11-27): the area instruments of the live music (public/assets/music/instruments.sf3, played by spessasynth_lib next to piano.sf3): ONLY the melodic presets (bank 0) whose GM program numbers are listed,
// cut out of FluidR3_GM, with the samples compressed to Ogg Vorbis like the piano (make-sf3.mjs). The game's (Q778, 23 programs, 5.3 MB at quality 2): 46 Orchestral Harp, 52 Ahh Choir, 73 Flute, 68 Oboe, 48 String Ensemble, 40 Violin, 42 Cello, 45 Pizzicato, 24 Nylon Guitar, 104 Sitar, 75 Pan Flute, 79 Ocarina, 108 Kalimba, 21 Accordion, 71 Clarinet, 70 Bassoon, 60 French Horn, 74 Recorder, 8 Celesta, 10 Music Box, 11 Vibraphone, 12 Marimba, 6 Harpsichord (was the first four, about 1 MB).
// Usage: node tools/music/make-instruments.mjs FluidR3_GM.sf2 out.sf3 quality 46,52,73,68,48,40,42,45,24,104,75,79,108,21,71,70,60,74,8,10,11,12,6
// The source: FluidR3_GM (MIT licence, Frank Wen 2000-2002, Toby Smithe 2008; credit only), the Debian package fluid-soundfont-gm 3.1-6 (usr/share/sounds/sf2/FluidR3_GM.sf2, 148 MB, never committed; its licence text is
// public/assets/licenses/fluidr3.txt). The same SF2 renders the recorded area versions (tools/music/render-area.sh).
// Needs spessasynth_core (comes with spessasynth_lib) and wasm-media-encoders (MIT, a devDependency).
import { readFileSync, writeFileSync } from 'node:fs';
import { SoundBankLoader } from 'spessasynth_core';
import { createOggEncoder } from 'wasm-media-encoders';
const [, , inp, out, q, progs] = process.argv;
if (!inp || !out || q === undefined || !progs) { console.error('usage: node tools/music/make-instruments.mjs FluidR3_GM.sf2 out.sf3 quality 46,52,73,68'); process.exit(1); }
const keep = new Set(progs.split(',').map(Number));
const bank = SoundBankLoader.fromArrayBuffer(readFileSync(inp).buffer);
// only the listed programs of bank 0 stay (no drum kit, no variation banks); the bank has no program 0, so the piano of piano.sf3 is never shadowed
for (const p of [...bank.presets]) if (p.isGMGSDrum || p.bankMSB !== 0 || p.bankLSB > 0 || !keep.has(p.program)) bank.deletePreset(p);
bank.removeUnusedElements();
console.log('kept', bank.presets.map((p) => p.program + ' ' + p.name).join(' | '), 'samples', bank.samples.length);
const enc = await createOggEncoder();
const encode = async (pcm, rate) => { enc.configure({ channels: 1, sampleRate: rate, vbrQuality: Number(q) }); const a = enc.encode([pcm]).slice(); const b = enc.finalize().slice(); const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
await bank.setSampleFormat({ format: 'compressed', compressionFunction: encode });
const buf = bank.writeSF2({});
writeFileSync(out, new Uint8Array(buf));
console.log(out, (buf.byteLength / 1e6).toFixed(2), 'MB');

// Q349 S2: SF2 -> SF3 (the samples compressed to Ogg Vorbis), for the live piano (public/assets/music/piano.sf3, played by spessasynth_lib in the browser).
// Usage: node tools/music/make-sf3.mjs in.sf2 out.sf3 quality      (quality = the Vorbis VBR quality, -1..10; the game's is 2 -> 3.14 MB from the 57 MB original, Pavel 2026-11-27: "q2 sounds good")
// The game's: FreePats Upright Piano KW SF2 20220221 (CC0), https://freepats.zenvoid.org/Piano/UprightPianoKW/UprightPianoKW-SF2-20220221.7z (the same soundfont render-music.sh uses).
// Needs spessasynth_core (comes with spessasynth_lib) and wasm-media-encoders (MIT, a devDependency).
import { readFileSync, writeFileSync } from 'node:fs';
import { SoundBankLoader } from 'spessasynth_core';
import { createOggEncoder } from 'wasm-media-encoders';
const [, , inp, out, q] = process.argv;
if (!inp || !out || q === undefined) { console.error('usage: node tools/music/make-sf3.mjs in.sf2 out.sf3 quality'); process.exit(1); }
const bank = SoundBankLoader.fromArrayBuffer(readFileSync(inp).buffer);
const enc = await createOggEncoder();
const encode = async (pcm, rate) => {
  enc.configure({ channels: 1, sampleRate: rate, vbrQuality: Number(q) });
  const parts = []; let n = 0;
  const a = enc.encode([pcm]).slice(); const b = enc.finalize().slice(); parts.push(a, b); n = a.length + b.length;
  const outb = new Uint8Array(n); let o = 0; for (const p of parts) { outb.set(p, o); o += p.length; }
  return outb;
};
await bank.setSampleFormat({ format: 'compressed', compressionFunction: encode });
const buf = bank.writeSF2({});
writeFileSync(out, new Uint8Array(buf));
console.log(out, (buf.byteLength / 1e6).toFixed(2), 'MB');

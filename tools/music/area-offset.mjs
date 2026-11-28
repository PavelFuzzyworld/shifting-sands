// Q350: where the piano recording starts inside the untrimmed render, so the area versions can be cut at the SAME sample (tools/music/render-area.sh).
// Usage: node tools/music/area-offset.mjs untrimmed.s16 trimmed.s16     (both: 44.1 kHz stereo signed 16-bit raw, the trimmed one made from the untrimmed one by the silence trim of render-music.sh)
// Prints "<start frame> <frames in the trimmed file>": the trim only drops leading and trailing frames, so the trimmed file is found inside the untrimmed one bit for bit.
import { readFileSync } from 'node:fs';
const [, , full, cut] = process.argv;
const a = readFileSync(full), b = readFileSync(cut);
const at = a.indexOf(b.subarray(0, Math.min(b.length, 65536)));
if (at < 0 || at % 4) { console.error('the trimmed file is not inside the untrimmed one'); process.exit(1); }
console.log(at / 4, b.length / 4);

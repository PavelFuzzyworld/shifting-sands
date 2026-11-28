// Q558 S3: renders the storm's singing bowls (and a few seconds of storm music) to WAV files for listening, no browser needed:
//   node --experimental-strip-types --no-warnings tools/bowl-check.mjs [strength 0..1, default 0.7] [seconds, default 30]
// Writes screenshots/audio/YYYY-MM-DD-bowl-strike.wav (one D3 strike) and ...-storm-music.wav (bowls + drone at that strength, from the same pure code the game uses).
import { mkdirSync, writeFileSync } from 'node:fs'
import { bowlAudible, bowlEnv, bowlPartials } from '../src/audio/bowl.ts'
import { stormMusicStep, newStormMusic } from '../src/audio/stormMusic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { shotPath } from './shotPath.mjs'

const SR = 44100
const strength = Number(process.argv[2] ?? 0.7), secs = Number(process.argv[3] ?? 30)
const life = TUNING.stormLook.bowlLife

function addBowl(buf, at, f0, gain) {
  for (const p of bowlPartials(f0, gain, life)) {
    const n = Math.min(buf.length, Math.floor((at + 0.05 + p.life) * SR))
    for (let i = Math.floor(at * SR); i < n; i++) {
      const t = i / SR, e = bowlEnv(p, t - at)
      buf[i] += e * (Math.sin(2 * Math.PI * p.freq * t) + Math.sin(2 * Math.PI * (p.freq + p.beat) * t))
    }
  }
}
function wav(path, buf) {
  let peak = 1e-9; for (const v of buf) peak = Math.max(peak, Math.abs(v))
  const out =Buffer.alloc(44 + buf.length * 2)
  out.write('RIFF', 0); out.writeUInt32LE(36 + buf.length * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
  out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(buf.length * 2, 40)
  buf.forEach((v, i) => out.writeInt16LE(Math.round((v / peak) * 0.9 * 32767), 44 + i * 2))
  writeFileSync(path, out); console.log(path, `(peak before normalising ${peak.toFixed(3)})`)
}
mkdirSync('screenshots/audio', { recursive: true })
const one = new Float64Array(SR * (life + 1)); addBowl(one, 0.1, 146.83, 0.22)
wav(shotPath('screenshots/audio/bowl-strike.wav'), one)

const mix = new Float64Array(SR * secs), st = newStormMusic(), ends = []
let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
for (let t = 0; t < secs; t += 1 / 60) {
  while (ends.length && ends[0] <= t) ends.shift()
  const k = stormMusicStep(st, strength, 1 / 60, ends.length, rand)
  if (k) { addBowl(mix, t, k.freq, k.gain); ends.push(t + bowlAudible(life)) }
}
const d = TUNING.stormLook.drone * strength, f = TUNING.stormLook.droneFreq
for (let i = 0; i < mix.length; i++) { const t = i / SR, ramp = Math.min(1, t / TUNING.stormLook.musicFade); mix[i] += ramp * d * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * 2.003 * f * t) + 0.5 * Math.sin(2 * Math.PI * 0.997 * f * t)) }
wav(shotPath('screenshots/audio/storm-music.wav'), mix)

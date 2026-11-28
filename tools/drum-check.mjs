// Q589: renders the drums of an approaching dust storm to a WAV file for listening, no browser needed:
//   node --experimental-strip-types --no-warnings tools/drum-check.mjs
// Writes screenshots/audio/YYYY-MM-DD-storm-drums.wav: a storm coming from TUNING.stormLook.drumLead s away to the ship (the drums build), then 10 s of handover as it reaches the ship (the drums fade
// as the bowls would take over). From the same pure code the game uses (stormApproach, drumLevel, drumHits, drumBpm, drumVoice); the body and slap are rendered here as the engine plays them.
import { mkdirSync, writeFileSync } from 'node:fs'
import { DRUM_MIN, DRUM_STEPS, drumBpm, drumHits, drumLevel, drumVoice, stormApproach } from '../src/audio/stormDrums.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { shotPath } from './shotPath.mjs'

const SR = 44100, lead = TUNING.stormLook.drumLead, secs = lead + 12
let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
function addHit(buf, at, h) {
  const v = drumVoice(h.kind), n = Math.floor((v.life + 0.05) * SR), i0 = Math.floor(at * SR)
  let ph = 0, lp = 0
  for (let i = 0; i < n && i0 + i < buf.length; i++) {
    const t = i / SR, f = t < v.drop ? v.f0 * Math.pow(v.f1 / v.f0, t / v.drop) : v.f1
    ph += 2 * Math.PI * f / SR
    const env = t < 0.004 ? t / 0.004 : Math.pow(1e-3, t / v.life)
    let s = h.gain * env * Math.sin(ph)
    if (t < v.slapLife) { const w = rand() * 2 - 1; lp += (w - lp) * Math.min(1, 2 * Math.PI * v.slapFreq / SR); s += h.gain * v.slap * Math.pow(1e-3, t / v.slapLife) * (w - lp) }
    buf[i0 + i] += s
  }
}
function wav(path, buf) {
  let peak = 1e-9; for (const v of buf) peak = Math.max(peak, Math.abs(v))
  const out = Buffer.alloc(44 + buf.length * 2)
  out.write('RIFF', 0); out.writeUInt32LE(36 + buf.length * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
  out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(buf.length * 2, 40)
  buf.forEach((v, i) => out.writeInt16LE(Math.round((v / peak) * 0.9 * 32767), 44 + i * 2))
  writeFileSync(path, out); console.log(path, `(peak before normalising ${peak.toFixed(3)})`)
}
mkdirSync('screenshots/audio', { recursive: true })
const mix = new Float64Array(SR * secs)
let lv = 0, next = 0, step = 0
for (let t = 0; t < secs; t += 1 / 60) {
  const arrival = Math.max(0, lead - t), strength = t > lead ? Math.min(1, (t - lead) / 10) : 0 // (it reaches the ship at `lead` s and grows over 10 s)
  lv += (drumLevel(stormApproach(arrival), strength) - lv) * Math.min(1, (1 / 60) / TUNING.stormLook.musicFade)
  if (lv < DRUM_MIN) { next = t; step = 0; continue }
  while (next < t + 0.2) { for (const h of drumHits(step, lv)) addHit(mix, next, h); next += 60 / drumBpm(lv) / 2; step = (step + 1) % DRUM_STEPS }
}
wav(shotPath('screenshots/audio/storm-drums.wav'), mix)

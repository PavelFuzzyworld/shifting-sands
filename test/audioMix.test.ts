import { describe, expect, it } from 'vitest'
import { audioMix, crunchFor, quietShip, quietWorld, stepQuiet, masterGain, musicGain, chooseMusicEngine, musicFile, nextTrack, thumpFor, type AudioIn } from '../src/audio/mix.ts'
import { existsSync } from 'node:fs'
import { TRACKS } from '../src/content/about.ts'
import { buildHash, resolveShip } from '../src/sim/collision.ts'
import { newShip } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'

const calm: AudioIn = { speed: 0, slip: 0, rough: 0, brake: 0, scrape: 0, dust: 0, gust: 0, throttle: 0 }

describe('audio mix: the Ridge Line\'s trains (Q260)', () => {
  it('the rumble hook is silent at its default gain 0, and with a gain it grows as a train comes nearer and is gone beyond 200 m', () => {
    expect(TUNING.audio.train).toBe(0)
    expect(audioMix({ ...calm, trainDist: 10 }).train.gain).toBe(0)
    const was = TUNING.audio.train
    TUNING.audio.train = 0.5
    try {
      expect(audioMix(calm).train.gain).toBe(0) // none near
      expect(audioMix({ ...calm, trainDist: 250 }).train.gain).toBe(0)
      expect(audioMix({ ...calm, trainDist: 100 }).train.gain).toBeCloseTo(0.25, 9)
      expect(audioMix({ ...calm, trainDist: 20 }).train.gain).toBeGreaterThan(audioMix({ ...calm, trainDist: 100 }).train.gain)
      expect(audioMix({ ...calm, trainDist: 0 }).train.gain).toBeLessThanOrEqual(1)
    } finally { TUNING.audio.train = was }
  })
})

describe('audio mix', () => {
  it('is silent at rest apart from the wind bed (and the engine hook, gain 0)', () => {
    const m = audioMix(calm)
    expect(m.hiss.gain).toBe(0)
    expect(m.scrape.gain).toBe(0)
    expect(m.engine.gain).toBe(0)
    expect(m.wind.gain).toBeCloseTo(TUNING.audio.wind * 0.5)
  })
  it('the wind grows with gusts and dust, never above 1', () => {
    expect(audioMix({ ...calm, gust: 1 }).wind.gain).toBeGreaterThan(audioMix(calm).wind.gain)
    expect(audioMix({ ...calm, dust: 1 }).wind.gain).toBeGreaterThan(audioMix(calm).wind.gain)
    expect(audioMix({ ...calm, gust: 1, dust: 1 }).wind.gain).toBeLessThanOrEqual(1)
  })
  it('the hiss rises monotonically with speed and stays within 0..1', () => {
    let prev = -1
    for (let v = 0; v <= 60; v += 2) {
      const g = audioMix({ ...calm, speed: v }).hiss.gain
      expect(g).toBeGreaterThanOrEqual(prev)
      expect(g).toBeLessThanOrEqual(1)
      prev = g
    }
    expect(audioMix({ ...calm, speed: 28 }).hiss.freq).toBeGreaterThan(audioMix({ ...calm, speed: 5 }).hiss.freq)
  })
  it('the scrape is 0 without contact and rises with the speed along the obstacle', () => {
    expect(audioMix({ ...calm, speed: 10, scrape: 0 }).scrape.gain).toBe(0)
    expect(audioMix({ ...calm, scrape: 0.2 }).scrape.gain).toBe(0)
    expect(audioMix({ ...calm, scrape: 8 }).scrape.gain).toBeGreaterThan(audioMix({ ...calm, scrape: 2 }).scrape.gain)
  })
  it('a thump needs a real hit, keeps its gap, and is louder for a bigger one', () => {
    const st = { lastT: -1 }
    expect(thumpFor(0.3, 5, st)).toBeNull()
    const soft = thumpFor(2, 5, st)!
    expect(soft).not.toBeNull()
    expect(thumpFor(8, 5.05, st)).toBeNull() // inside the gap
    const hard = thumpFor(8, 6, st)!
    expect(hard.gain).toBeGreaterThan(soft.gain)
    expect(hard.ms).toBeGreaterThan(soft.ms)
  })
  it('a crunch has its own 0.15 s gap', () => {
    const st = { lastT: -1 }
    expect(crunchFor(1, st)).not.toBeNull()
    expect(crunchFor(1.1, st)).toBeNull()
    expect(crunchFor(1.2, st)).not.toBeNull()
  })
  it('the master is 0 when off, paused, on the map or hidden, else (volume / 100)^2', () => {
    const on = { soundOn: true, soundVolume: 60 }
    expect(masterGain({ ...on, soundOn: false }, false, false, false)).toBe(0)
    expect(masterGain(on, true, false, false)).toBe(0)
    expect(masterGain(on, false, true, false)).toBe(0)
    expect(masterGain(on, false, false, true)).toBe(0)
    expect(masterGain(on, false, false, false)).toBeCloseTo(0.36)
    expect(masterGain({ ...on, soundVolume: 100 }, false, false, false)).toBeCloseTo(TUNING.audio.master)
  })
})

describe('ship scrape (Q195)', () => {
  it('sliding along a wall gives scrape > 0, open sand gives 0', () => {
    const wall = buildHash([{ x: 3.2, z: 0, r: 2.5, kind: 'rock' }])
    const s = newShip(0, 0, 0)
    s.vx = 0.5; s.vz = 8 // mostly along the wall, a little into it
    resolveShip(wall, s)
    expect(s.scrape ?? 0).toBeGreaterThan(5)
    const open = newShip(0, 0, 0)
    open.vz = 8
    resolveShip(buildHash([]), open)
    expect(open.scrape).toBe(0)
  })
})

describe('music gain (Q333)', () => {
  it('follows the Music setting alone (volume squared), mutes when off or hidden, and has no paused / map input: it plays on while paused and on the map', () => {
    const on = { musicOn: true, musicVolume: 50 }
    expect(musicGain(on, false)).toBeCloseTo(TUNING.audio.music * 0.25)
    expect(musicGain({ ...on, musicVolume: 100 }, false)).toBeCloseTo(TUNING.audio.music)
    expect(musicGain({ ...on, musicOn: false }, false)).toBe(0)
    expect(musicGain({ ...on, musicVolume: 0 }, false)).toBe(0)
    expect(musicGain(on, true)).toBe(0)
    expect(musicGain.length).toBe(2)
  })
})

describe('music playlist (Q350 first step)', () => {
  it('plays the tracks in order and goes round again; an unknown or no track starts at the first', () => {
    const order = ['a', 'b', 'c']
    expect(nextTrack(order, 'a')).toBe('b')
    expect(nextTrack(order, 'c')).toBe('a')
    expect(nextTrack(order, null)).toBe('a')
    expect(nextTrack(order, 'zzz')).toBe('a')
    expect(nextTrack(['solo'], 'solo')).toBe('solo') // one piece = a loop
  })
  it('every track in TRACKS has both its .ogg and its .m4a, and Reverie still comes first', () => {
    const stems = Object.keys(TRACKS)
    expect(stems[0]).toBe('reverie')
    expect(stems.length).toBeGreaterThanOrEqual(2)
    for (const s of stems) for (const ext of ['ogg', 'm4a']) expect(existsSync(`public/assets/music/${s}.${ext}`), `${s}.${ext}`).toBe(true)
    for (const s of stems) expect(existsSync(`public/assets/licenses/music-${s}.txt`), `licence note for ${s}`).toBe(true)
    // Q349 S2: the live engine plays the same pieces from their MIDI files with one soundfont, and its library's licence text ships
    for (const s of stems) expect(existsSync(`public/assets/music/${s}.mid`), `${s}.mid`).toBe(true)
    expect(existsSync('public/assets/music/piano.sf3')).toBe(true)
    expect(existsSync('public/assets/licenses/spessasynth.txt')).toBe(true)
    // Q350 regional music: each piece also exists on harp, choir, flute and oboe (Ogg only: no .m4a), one soundfont holds those four instruments, and FluidR3's licence text ships
    for (const s of stems) for (const i of ['harp', 'choir', 'flute', 'oboe']) {
      expect(existsSync(`public/assets/music/${s}.${i}.ogg`), `${s}.${i}.ogg`).toBe(true)
      expect(existsSync(`public/assets/music/${s}.${i}.m4a`), `${s}.${i}.m4a (there is none on purpose)`).toBe(false)
    }
    expect(existsSync('public/assets/music/instruments.sf3')).toBe(true)
    expect(existsSync('public/assets/licenses/fluidr3.txt')).toBe(true)
  })
  it('musicFile (Q350): the piano is the plain file, the area versions are .ogg only, the m4a path is piano everywhere', () => {
    expect(musicFile('reverie', 'piano', 'ogg')).toBe('reverie.ogg')
    expect(musicFile('reverie', 'piano', 'm4a')).toBe('reverie.m4a')
    expect(musicFile('reverie', 'harp', 'ogg')).toBe('reverie.harp.ogg')
    expect(musicFile('reverie', 'oboe', 'm4a')).toBe('reverie.m4a')
  })
})

describe('the ship\'s sounds fade while the world is frozen (Pavel, 2026-11-20)', () => {
  it('steps to 0 over frozenFade s while frozen and back to 1 after; never past the ends', () => {
    const F = TUNING.audio.frozenFade, n = Math.ceil(F * 60)
    let q = 1
    for (let i = 0; i < n / 2; i++) q = stepQuiet(q, true, 1 / 60)
    expect(q).toBeGreaterThan(0.4); expect(q).toBeLessThan(0.6) // (a fade, not a cut)
    for (let i = 0; i < n; i++) q = stepQuiet(q, true, 1 / 60)
    expect(q).toBe(0)
    for (let i = 0; i < 2 * n; i++) q = stepQuiet(q, false, 1 / 60)
    expect(q).toBe(1)
  })
  it('scales only the ship\'s voices (hiss, scrape, engine); the wind and the train stay', () => {
    const m = { wind: { gain: 0.3, freq: 400 }, hiss: { gain: 0.4, freq: 3000 }, scrape: { gain: 0.2, freq: 1600 }, engine: { gain: 0.1, freq: 60 }, train: { gain: 0.05, freq: 140 }, roar: { gain: 0.3, freq: 900 } }
    const h = quietShip(m, 0.5)
    expect([h.hiss.gain, h.scrape.gain, h.engine.gain]).toEqual([0.2, 0.1, 0.05])
    expect(h.wind).toEqual(m.wind); expect(h.train).toEqual(m.train); expect(h.roar).toEqual(m.roar); expect(h.hiss.freq).toBe(3000)
    expect(quietShip(m, 1)).toBe(m)
  })
  it('Q541: docked at a village the world\'s voices (wind, train) fade with quietWorld; the ship\'s stay to quietShip', () => {
    const m = { wind: { gain: 0.3, freq: 400 }, hiss: { gain: 0.4, freq: 3000 }, scrape: { gain: 0.2, freq: 1600 }, engine: { gain: 0.1, freq: 60 }, train: { gain: 0.04, freq: 140 }, roar: { gain: 0.4, freq: 900 } }
    const h = quietWorld(m, 0.5)
    expect([h.wind.gain, h.train.gain, h.roar.gain]).toEqual([0.15, 0.02, 0.2]); expect(h.hiss).toEqual(m.hiss); expect(h.wind.freq).toBe(400)
    expect(quietWorld(m, 1)).toBe(m)
  })
})

describe('chooseMusicEngine (Q349 S2)', () => {
  const desktop = { mobile: false, worklet: true }, phone = { mobile: true, worklet: true }
  it('auto: live on a desktop, recorded on a phone or tablet', () => {
    expect(chooseMusicEngine('auto', desktop)).toBe('live')
    expect(chooseMusicEngine('auto', phone)).toBe('recorded')
  })
  it('live and recorded are as chosen, on any device', () => {
    expect(chooseMusicEngine('live', phone)).toBe('live')
    expect(chooseMusicEngine('live', desktop)).toBe('live')
    expect(chooseMusicEngine('recorded', desktop)).toBe('recorded')
    expect(chooseMusicEngine('recorded', phone)).toBe('recorded')
  })
  it('no AudioWorklet (an insecure page, an old browser): recorded whatever the setting', () => {
    for (const m of ['auto', 'live', 'recorded'] as const) for (const mobile of [false, true]) expect(chooseMusicEngine(m, { mobile, worklet: false })).toBe('recorded')
  })
})

describe('audio mix: the storm\'s roar (Q558 S1: "a roaring wind")', () => {
  const calm = { speed: 0, slip: 0, rough: 0, brake: 0, scrape: 0, dust: 0.5, gust: 0.2, throttle: 0 }
  it('no storm: silent, and every other voice is the old mix', () => {
    const a = audioMix(calm), b = audioMix({ ...calm, storm: 0 })
    expect(a.roar.gain).toBe(0)
    expect(b).toEqual(a)
    const { roar: _r, ...rest } = audioMix({ ...calm, storm: 1 })
    const { roar: _s, ...rest0 } = a
    expect(rest).toEqual(rest0) // (the roar is its own voice: it does not touch the wind, hiss, scrape, engine or train)
  })
  it('grows with the strength (louder, brighter), is the tuned gain at 1, and clamps outside 0..1', () => {
    const g = (s: number) => audioMix({ ...calm, storm: s }).roar
    expect(g(0.25).gain).toBeGreaterThan(0)
    expect(g(0.5).gain).toBeGreaterThan(g(0.25).gain); expect(g(1).gain).toBeGreaterThan(g(0.5).gain)
    expect(g(0.5).freq).toBeGreaterThan(g(0.25).freq)
    expect(g(1).gain).toBeCloseTo(TUNING.stormLook.roar, 9); expect(g(1).freq).toBeCloseTo(TUNING.stormLook.roarFreqHigh, 9)
    expect(g(7).gain).toBe(g(1).gain); expect(g(-1).gain).toBe(0)
  })
  it('is a world sound: quietWorld (docked, Sound off through the master) silences it, quietShip does not', () => {
    const m = audioMix({ ...calm, storm: 1 })
    expect(quietWorld(m, 0).roar.gain).toBe(0)
    expect(quietShip(m, 0).roar.gain).toBe(m.roar.gain)
  })
})

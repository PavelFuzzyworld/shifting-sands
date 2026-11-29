// DEV ONLY: the music listening page (Pavel 2026-11-28: "list for the songs, then a button for each instrument. start the song, swap quickly between instruments").
// Served by the vite dev server at /tools/music-listen/ (the local main menu's "Music listening page" row opens it); never part of the production build (vite builds index.html only).
// Plays every game piece (src/content/about.ts TRACKS, then the fight's two pieces FIGHT_TRACKS) LIVE through the game's own synth (src/audio/liveMusic.ts: spessasynth + piano.sf3 + instruments.sf3, the same
// crossfade the areas use) or from the RECORDED files (public/assets/music/<stem>[.<instrument>].ogg), and swaps the instrument while the piece plays, at the same spot.
// Extra recordings to audition (e.g. fight-music previews) can be dropped into this folder as .m4a (git-ignored) and listed in EXTRA; a missing file is simply not listed.
// Controller + keyboard (the controller-reachable rule): D-pad up / down (arrows) = choose a piece, Cross (Enter / Space) = play it / pause, D-pad left / right (arrows) = instrument,
// Square (E) = Live / Recorded, Triangle (F) = swap fade, Circle (Esc) = back to the game.
import { createLiveMusic, type LiveMusic } from '../../src/audio/liveMusic.ts'
import { FIGHT_TRACKS, fightTrackOf, TRACKS, MUSIC_INSTRUMENT_TEXT } from '../../src/content/about.ts'
import { RECORDED_INSTRUMENTS, type MusicArea } from '../../src/sim/musicArea.ts'

const INSTRUMENTS = Object.keys(MUSIC_INSTRUMENT_TEXT) as MusicArea[]
const FADES: [string, number][] = [['Instant', 0], ['0.5 s', 0.5], ['4 s (as in the game)', 4]]
const EXTRA: { file: string; title: string; sub: string }[] = [
  { file: '2026-11-28-fight-agitato-strings.m4a', title: 'Song without Words, Op. 19 No. 5', sub: 'Mendelssohn · strings preview · 170 bpm' },
]
type Entry = { kind: 'piece'; stem: string; title: string; sub: string } | { kind: 'extra'; file: string; title: string; sub: string }
const entries: Entry[] = [...Object.entries(TRACKS), ...FIGHT_TRACKS.map((t) => [t.stem, t] as const)].map(([stem, t]) => ({ kind: 'piece', stem, title: t.title, sub: fightTrackOf(stem) ? `${t.composer} · the fight's music (strings in the game)` : t.composer })) // (Q774: the fight's Scherzo, last: not in the playlist)

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement
let engine: 'live' | 'recorded' = 'live', fadeIx = 0, inst: MusicArea = 'piano', cursor = 0, playing = false, duration = 0
let cur: Entry | null = null
let ctx: AudioContext | undefined, live: LiveMusic | undefined
const rec = new Audio()

function ensureLive(): LiveMusic {
  if (live) return live
  ctx = new AudioContext()
  const bus = ctx.createGain(); bus.connect(ctx.destination)
  live = createLiveMusic(ctx, bus, '/', {
    onEnded: () => { playing = false; render() },
    onTick: () => {},
    onFail: () => { const t = now(), was = playing && cur !== null; engine = 'recorded'; if (was) start(t); else render(); alert('The live synth failed to start: switched to Recorded.') }, // (the piece goes on from where it was, as the file)
  })
  live.setArea(inst, 0)
  return live
}
/** The recorded file for an instrument; one with no recording yet plays the piano file, as in the game (src/audio/engine.ts). */
const recInst = (i: MusicArea): MusicArea => (RECORDED_INSTRUMENTS.has(i) ? i : 'piano')
const recUrl = (stem: string, i: MusicArea): string => { const r = recInst(i); return `/assets/music/${stem}${r === 'piano' ? '' : '.' + r}.ogg` }
const usesLive = (): boolean => engine === 'live' && cur?.kind === 'piece'
const now = (): number => (usesLive() ? (live?.stem() === (cur as { stem: string }).stem ? live.time() : 0) : rec.currentTime)
let startToken = 0 // (the latest start() only: a pause, a seek or a swap while a file is still loading must not let the old start play)
const stopAll = (): void => { startToken++; live?.pause(); rec.pause() }

/** Starts the current entry at `t` seconds on the current engine (an extra recording always plays as a file). */
function start(t: number): void {
  if (!cur) return
  stopAll()
  if (usesLive() && cur.kind === 'piece') {
    const l = ensureLive(); void ctx?.resume()
    l.setArea(inst, 0); l.load(cur.stem, t); l.play()
  } else {
    rec.src = cur.kind === 'piece' ? recUrl(cur.stem, inst) : cur.file
    const mine = startToken
    rec.addEventListener('loadedmetadata', () => { if (mine === startToken && playing) { rec.currentTime = t; void rec.play() } }, { once: true })
  }
  playing = true; render()
}
function choose(ix: number): void {
  const e = entries[ix]
  if (!e) return
  cursor = ix
  if (cur === e) { togglePlay(); return }
  cur = e; duration = 0
  const probe = new Audio(); probe.preload = 'metadata'; probe.src = e.kind === 'piece' ? recUrl(e.stem, 'piano') : e.file // (the recording's length = the piece's length, for the slider)
  probe.addEventListener('loadedmetadata', () => { duration = probe.duration; render() }, { once: true })
  start(0)
}
function pickInstrument(i: MusicArea): void {
  const old = inst
  inst = i
  if (usesLive()) live?.setArea(i, FADES[fadeIx]?.[1] ?? 0)
  else if (cur?.kind === 'piece' && playing && recInst(old) !== recInst(i)) start(rec.currentTime) // (two instruments with no recording both are the piano file: no reload)
  render()
}
function pickEngine(e: 'live' | 'recorded'): void {
  if (e === engine) return
  const t = now(); engine = e
  if (cur && playing) start(t); else stopAll()
  render()
}
function togglePlay(): void {
  if (!cur) { choose(cursor); return }
  if (playing) { stopAll(); playing = false; render() } else start(now())
}
const stepInstrument = (d: number): void => pickInstrument(INSTRUMENTS[(INSTRUMENTS.indexOf(inst) + d + INSTRUMENTS.length) % INSTRUMENTS.length] as MusicArea)
const moveCursor = (d: number): void => { cursor = Math.max(0, Math.min(entries.length - 1, cursor + d)); render(); $('list').children[cursor]?.scrollIntoView({ block: 'nearest' }) }
const backToGame = (): void => { stopAll(); location.assign('/') }

const mm = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
function buttons(el: HTMLElement, items: [string, string][], on: string, click: (k: string) => void): void {
  el.replaceChildren(...items.map(([k, label]) => {
    const b = document.createElement('button'); b.textContent = label; b.className = k === on ? 'on' : ''
    b.onclick = () => click(k); return b
  }))
}
function render(): void {
  buttons($('engine'), [['live', 'Live synth'], ['recorded', 'Recorded']], engine, (k) => pickEngine(k as 'live' | 'recorded'))
  buttons($('fade'), FADES.map(([l], i) => [String(i), l]), String(fadeIx), (k) => { fadeIx = Number(k); render() })
  $('fadeRow').style.opacity = engine === 'live' ? '1' : '0.4'
  buttons($('instruments'), INSTRUMENTS.map((i) => [i, MUSIC_INSTRUMENT_TEXT[i]]), inst, (k) => pickInstrument(k as MusicArea))
  $('list').replaceChildren(...entries.map((e, i) => {
    const li = document.createElement('li')
    li.className = [e === cur ? 'on' : '', i === cursor ? 'cursor' : '', e.kind === 'extra' ? 'extra' : ''].join(' ')
    li.innerHTML = `<b>${e.title}</b> <span>${e.sub}</span>`; li.onclick = () => choose(i); return li
  }))
  $('play').textContent = playing ? 'Pause' : 'Play'
}
function status(): void {
  const t = now(), slider = $('seek') as HTMLInputElement
  if (document.activeElement !== slider) { slider.max = String(duration || 1); slider.value = String(t) }
  const heard = cur?.kind === 'extra' ? 'recording' : usesLive() ? (live?.heard() ? MUSIC_INSTRUMENT_TEXT[live.instrument()] : playing ? 'loading…' : '') : MUSIC_INSTRUMENT_TEXT[recInst(inst)] + (recInst(inst) !== inst ? ' (no recording yet)' : '')
  $('status').textContent = cur ? `${cur.title} · ${mm(t)}${duration ? ' / ' + mm(duration) : ''} · ${usesLive() ? 'live' : 'recorded'}${heard ? ' · ' + heard : ''}` : 'Pick a piece.'
}

// controller: edges of the standard mapping (0 Cross, 1 Circle, 2 Square, 3 Triangle, 12-15 D-pad up / down / left / right)
const PAD: Record<number, () => void> = {
  0: togglePlayOrChoose, 1: backToGame, 2: () => pickEngine(engine === 'live' ? 'recorded' : 'live'), 3: () => { fadeIx = (fadeIx + 1) % FADES.length; render() },
  12: () => moveCursor(-1), 13: () => moveCursor(1), 14: () => stepInstrument(-1), 15: () => stepInstrument(1),
}
function togglePlayOrChoose(): void { if (entries[cursor] !== cur) choose(cursor); else togglePlay() }
let held: boolean[] | null = null // (seeded from the first poll: a Cross still held from the main menu's row must not start a piece)
function frame(): void {
  const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p)
  if (pad) {
    const down = pad.buttons.map((b) => b.pressed)
    for (const k of Object.keys(PAD)) { const i = Number(k); if (held && down[i] && !held[i]) { void ctx?.resume(); PAD[i]?.() } }
    held = down
  }
  status()
  requestAnimationFrame(frame)
}
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return
  const k: Record<string, () => void> = {
    ArrowUp: () => moveCursor(-1), ArrowDown: () => moveCursor(1), ArrowLeft: () => stepInstrument(-1), ArrowRight: () => stepInstrument(1),
    Enter: togglePlayOrChoose, ' ': togglePlayOrChoose, e: PAD[2] as () => void, f: PAD[3] as () => void, Escape: backToGame,
  }
  const f = k[e.key]
  if (f) { e.preventDefault(); f() }
})
$('play').onclick = togglePlay
$('back').onclick = backToGame
;($('seek') as HTMLInputElement).onchange = (e) => { if (cur) start(Number((e.target as HTMLInputElement).value)) }
rec.addEventListener('ended', () => { playing = false; render() })

// the extra recordings that are really in the folder (vite answers a missing file with its index.html, 200 text/html: a real one is audio/*)
const found = async (file: string): Promise<boolean> => { const r = await fetch(file, { method: 'HEAD' }).catch(() => null); return !!r?.ok && (r.headers.get('content-type') ?? '').startsWith('audio/') }
void Promise.all(EXTRA.map(async (x) => (await found(x.file) ? x : null))).then((found) => {
  for (const x of found) if (x) entries.push({ kind: 'extra', ...x })
  render()
})
render(); frame()

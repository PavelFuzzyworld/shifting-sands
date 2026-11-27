// Music engine setting (Q349 S2, Pavel 2026-11-27): how the soundtrack is made. 'live' = a soundfont synth plays the pieces' MIDI files in the browser (src/audio/liveMusic.ts),
// 'recorded' = the .ogg / .m4a recordings (src/audio/engine.ts), 'auto' (the default) = live on a desktop, recorded on phones and tablets (the choice itself: src/audio/mix.ts chooseMusicEngine).
// Pure: no DOM, no audio.
export type MusicEngineMode = 'auto' | 'live' | 'recorded'
export const MUSIC_ENGINE_MODES: readonly MusicEngineMode[] = ['auto', 'live', 'recorded']
export const DEFAULT_MUSIC_ENGINE: MusicEngineMode = 'auto'
/** `dir` steps (+1 / -1) through the modes, wrapping (the pause menu's left / right). */
export const stepMusicEngine = (m: MusicEngineMode, dir: number): MusicEngineMode => MUSIC_ENGINE_MODES[(MUSIC_ENGINE_MODES.indexOf(m) + (dir < 0 ? -1 : 1) + MUSIC_ENGINE_MODES.length) % MUSIC_ENGINE_MODES.length]!
/** Saved data may hold anything: only the three known words count, else 'auto'. */
export const parseMusicEngine = (v: unknown): MusicEngineMode => (MUSIC_ENGINE_MODES as readonly unknown[]).includes(v) ? (v as MusicEngineMode) : DEFAULT_MUSIC_ENGINE

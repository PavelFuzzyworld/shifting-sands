// THE WORDS ARE IN src/content/text/en/about.yaml (Q776). The words of the pause menu's About tab (Q362, drawn by src/ui/pauseMenu.ts; it replaced the separate About pop-up) and of the
// "now playing" title on the pause screen (src/ui/nowPlaying.ts). Links are not words: SOURCE_URL is the public code browser, DIARY_URL the developer diary (Q574).
import EN from './text/en.gen.ts'

export const SOURCE_URL = 'https://github.com/PavelFuzzyworld/shifting-sands' // (GitHub since 2026-11-28, Pavel: the code.fuzzyworld.net pages are private now)
/** The developer diary (Q574: one page per release, docs/releases/X.Y.Z.md). Every build links its version's page on GitHub (Pavel 2026-11-28: "please point the developer diary to the github diary page"; src/main.ts diaryUrl). */
export const DIARY_URL = 'https://github.com/PavelFuzzyworld/shifting-sands/blob/main/docs/releases/'

/** The music the game can play (Q333): the file stem in public/assets/music/ -> what the pause screen shows. The order is the playlist's (one after the other, then round again). */
export const TRACKS: Record<string, { title: string; composer: string; score: string }> = EN.about.tracks
/** Q774 (Pavel, 2026-11-29) + Q788: the pieces that play during a fight (the Scherzo and Song without Words Op. 19 No. 5, both on strings), in the engine's turn order (src/audio/fightMusic.ts FIGHT_STEMS; a test checks they match).
 *  `stem` is the file stem in public/assets/music/; they are NOT in TRACKS (not in the playlist, not in the Music tab's list, never chosen by "next music"). */
export const FIGHT_TRACKS: readonly { readonly stem: string; title: string; composer: string; score: string }[] = [
  { stem: 'mendelssohn-scherzo-op16-2', ...EN.about.fightTrack },
  { stem: 'mendelssohn-sww-op19-5', ...EN.about.fightTrack2 },
]
/** The fight piece with this file stem, if it is one. */
export const fightTrackOf = (stem: string | null | undefined): (typeof FIGHT_TRACKS)[number] | undefined => FIGHT_TRACKS.find((t) => t.stem === stem)
/** The credit every piece shares (the Music tab's piece list shows it under the selected piece, with its own `score` line). */
export const MUSIC_RENDER_CREDIT: string = EN.about.musicRenderCredit
/** The Music tab's piece list (Pavel, 2026-11-18; on the Sound tab before Q735): the row words. */
export const MUSIC_MENU_TEXT: Record<'selectAll' | 'deselectAll' | 'selectAllCompact' | 'deselectAllCompact', string> = EN.about.musicMenu

/** Q730 (Pavel, 2026-11-27): the line under the composer in "Now playing": the instrument heard and the area the music follows (src/sim/musicArea.ts), joined as '{instrument} · {area}'. Q735: the same words name the
 *  instruments and the areas in the Sound tab's Instrument rows. Area names as on the map legend. */
export const MUSIC_INSTRUMENT_TEXT: Record<'piano' | 'harp' | 'choir' | 'flute' | 'oboe' | 'strings' | 'violin' | 'cello' | 'pizzicato' | 'guitar' | 'sitar' | 'panflute' | 'ocarina' | 'kalimba' | 'accordion' | 'clarinet' | 'bassoon' | 'horn' | 'recorder' | 'celesta' | 'musicbox' | 'vibraphone' | 'marimba' | 'harpsichord', string> = EN.about.musicInstrument
export const MUSIC_AREA_NAME: Record<'dunes' | 'flats' | 'badlands' | 'green' | 'forest', string> = EN.about.musicArea
/** Q735: the Sound tab's Instrument row and its value 'By region' (each area below it then has its own row). */
export const MUSIC_INSTRUMENT_MENU: Record<'row' | 'regions' | 'regionsCompact', string> = EN.about.musicInstrumentMenu

/** The About tab's words. `{version}` = package.json version, `{build}` = the git commit (+ '-dirty' for an uncommitted build), `{date}` = that commit's date; `credits` are indexed by ABOUT_SECTIONS below; `diary` (Q574) opens this version's page of the developer diary, `blockedTouch` is shown when the browser blocked a link (`{url}`). */
export const ABOUT_TEXT: {
  readonly nowPlaying: string; readonly heading: string; readonly blurb: string; readonly version: string; readonly creditsHeading: string
  readonly credits: readonly string[]; readonly source: string; readonly diary: string; readonly blockedTouch: string; readonly padNote: string
} = EN.about.about

const credit = (i: number): string => ABOUT_TEXT.credits[i] ?? ''

/** The About tab's text (Q646: one scrolled text; it used to be six pages turned by a Page row): its sections in order, each a heading and a few paragraphs (wrapped to the panel; `{version}` / `{build}` / `{date}` are filled by fillAbout). Any length: the text scrolls. */
export const ABOUT_SECTIONS: readonly { title: string; lines: readonly string[] }[] = [
  { title: ABOUT_TEXT.heading, lines: [ABOUT_TEXT.blurb, ABOUT_TEXT.version, SOURCE_URL] },
  { title: ABOUT_TEXT.creditsHeading, lines: [credit(0), credit(4), credit(9)] },
  { title: `${ABOUT_TEXT.creditsHeading}: music`, lines: [credit(1), credit(5), credit(6), credit(10)] },
  { title: `${ABOUT_TEXT.creditsHeading}: art and sound`, lines: [credit(2), credit(3)] },
  { title: `${ABOUT_TEXT.creditsHeading}: fonts`, lines: [credit(7), credit(8)] },
]

export const fillAbout = (t: string, vars: Record<string, string>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m)

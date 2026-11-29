// PLACEHOLDER (Q304): Pavel rewrites all text before launch. The words of the pause menu's About tab (Q362, drawn by src/ui/pauseMenu.ts; it replaced the separate About pop-up) and of the
// "now playing" title on the pause screen (src/ui/nowPlaying.ts). Keep the ids; change the words freely. Links are not words: SOURCE_URL is the public code browser, DIARY_URL the developer diary (Q574).
export const SOURCE_URL = 'https://github.com/PavelFuzzyworld/shifting-sands' // (GitHub since 2026-11-28, Pavel: the code.fuzzyworld.net pages are private now)
/** The developer diary (Q574: one page per release, docs/releases/X.Y.Z.md). Every build links its version's page on GitHub (Pavel 2026-11-28: "please point the developer diary to the github diary page"; src/main.ts diaryUrl). */
export const DIARY_URL = 'https://github.com/PavelFuzzyworld/shifting-sands/blob/main/docs/releases/'

/** The music the game can play (Q333): the file stem in public/assets/music/ -> what the pause screen shows. The order is the playlist's (one after the other, then round again). */
export const TRACKS: Record<string, { title: string; composer: string; score: string }> = {
  reverie: { title: 'Rêverie', composer: 'Claude Debussy', score: 'Score: MuseScore 4157506, Public Domain' },
  'beethoven-sonata17-adagio': { title: 'Sonata No. 17, Adagio', composer: 'Ludwig van Beethoven', score: 'Score: Stelios Samelis, Mutopia Project, Public Domain' },
  'pejacevic-gondellied': { title: 'Gondellied', composer: 'Dora Pejačević', score: 'Score: Stjepan Brbot, Mutopia Project, Public Domain' },
  'schubert-impromptu-d899-3': { title: 'Impromptu in G-flat', composer: 'Franz Schubert', score: 'Score: Ph. Raynaud, Mutopia Project, Public Domain' },
  'mendelssohn-gondellied-op19-6': { title: 'Venetian Boat Song', composer: 'Felix Mendelssohn', score: 'Score: Ryan Prince, Mutopia Project, CC BY 3.0' },
  'beethoven-pathetique-adagio': { title: 'Pathétique, Adagio cantabile', composer: 'Ludwig van Beethoven', score: 'Score: Chris Sawer, Mutopia Project, Public Domain' },
  // (Q596, 2026-11-22: five more, ordered so no composer plays twice in a row and the round ends on Schubert before Rêverie)
  'schumann-romanze-op28-2': { title: 'Romance in F-sharp', composer: 'Robert Schumann', score: 'Score: Rune Zedeler, Mutopia Project, Public Domain' },
  'joplin-solace': { title: 'Solace', composer: 'Scott Joplin', score: 'Score: Magnus Lewis-Smith, Mutopia Project, Public Domain' },
  'beethoven-sonata25-andante': { title: 'Sonata No. 25, Andante', composer: 'Ludwig van Beethoven', score: 'Score: Stelios Samelis, Mutopia Project, Public Domain' },
  'gottschalk-dying-swan': { title: 'The Dying Swan', composer: 'Louis Moreau Gottschalk', score: 'Score: Mutopia Project, Public Domain' },
  'schubert-impromptu-d935-2': { title: 'Impromptu in A-flat', composer: 'Franz Schubert', score: 'Score: Ph. Raynaud, Mutopia Project, Public Domain' },
}
/** The credit every piece shares (the Music tab's piece list shows it under the selected piece, with its own `score` line). */
export const MUSIC_RENDER_CREDIT = 'Played with the FreePats "Upright Piano KW" soundfont, CC0.'
/** The Music tab's piece list (Pavel, 2026-11-18; on the Sound tab before Q735): the row words. */
export const MUSIC_MENU_TEXT = { selectAll: 'Select all', deselectAll: 'Deselect all', selectAllCompact: 'Select all', deselectAllCompact: 'Deselect all' } as const

/** Q730 (Pavel, 2026-11-27): the line under the composer in "Now playing": the instrument heard and the area the music follows (src/sim/musicArea.ts), joined as '{instrument} · {area}'. Q735: the same words name the
 *  instruments and the areas in the Sound tab's Instrument rows. Area names as on the map legend. */
export const MUSIC_INSTRUMENT_TEXT = {
  piano: 'Piano', harp: 'Harp', choir: 'Choir', flute: 'Flute', oboe: 'Oboe',
  // (Q778: short names, the longest 11 letters: they sit in the Sound tab's value column, desktop and compact alike)
  strings: 'Strings', violin: 'Violin', cello: 'Cello', pizzicato: 'Pizzicato', guitar: 'Guitar', sitar: 'Sitar', panflute: 'Pan flute', ocarina: 'Ocarina', kalimba: 'Kalimba', accordion: 'Accordion', clarinet: 'Clarinet', bassoon: 'Bassoon', horn: 'Horn', recorder: 'Recorder', celesta: 'Celesta', musicbox: 'Music box', vibraphone: 'Vibraphone', marimba: 'Marimba', harpsichord: 'Harpsichord',
} as const
export const MUSIC_AREA_NAME = { dunes: 'Dunes', flats: 'Flats', badlands: 'Badlands', green: 'Green land', forest: 'Forest' } as const
/** Q735: the Sound tab's Instrument row and its value 'By region' (each area below it then has its own row). */
export const MUSIC_INSTRUMENT_MENU = { row: 'Instrument', regions: 'By region', regionsCompact: 'By region' } as const

export const ABOUT_TEXT = {
  nowPlaying: 'Now playing',
  heading: 'Shifting Sands',
  blurb: 'Sail a land ship across a desert of dunes, villages, and trade routes.',
  /** `{version}` = package.json version, `{build}` = the git commit (+ '-dirty' for an uncommitted build), `{date}` = that commit's date. */
  version: 'Version {version}, build {build} ({date})',
  creditsHeading: 'Credits',
  credits: [
    'Made by Pavel Safronov, with Claude Code (Anthropic).',
    'Music: Debussy, Rêverie; Beethoven, Sonata No. 17 and "Pathétique" Sonata, slow movements; Pejačević, Gondellied; Schubert, Impromptu D 899 No. 3. Public domain; Mutopia Project scores by Stelios Samelis, Chris Sawer, Stjepan Brbot and Ph. Raynaud.',
    '3D models, button glyphs, menu art, icons, and menu sounds: Kenney (kenney.nl), CC0.',
    'Controller drawings: "Controller style 1, 3 and 5" by xUMR (OpenGameArt), CC BY 4.0.',
    'Engine: LittleJS by Frank Force (MIT).',
    // (Q574: the music credit was split in two (index 5) when the About tab had pages; Q646 shows them as one section)
    'Mendelssohn, Venetian Boat Song Op. 19 No. 6: score by Ryan Prince, Mutopia Project, CC BY 3.0. Piano: FreePats Upright Piano KW soundfont (CC0).',
    // (Q596: more music)
    'More music, public domain Mutopia Project scores: Schumann, Romance Op. 28 No. 2 (Rune Zedeler); Joplin, Solace (Magnus Lewis-Smith); Beethoven, Sonata No. 25, Andante (Stelios Samelis); Gottschalk, The Dying Swan; Schubert, Impromptu D 935 No. 2 (Ph. Raynaud).',
    // (Q682: the fonts, indexes 7 and 8: the OFL and the Apache licence each ask for the copyright notice to be kept; the About tab's own section, 'Credits: fonts')
    'Text: Fraunces, Copyright 2020 The Fraunces Project Authors (github.com/undercasetype/Fraunces), SIL Open Font License 1.1.',
    'Titles: Special Elite, Copyright (c) 2010 by Brian J. Bonislawsky DBA Astigmatic (AOETI), Apache License 2.0 (via Fontsource / Google Fonts).',
    // (Q349 S2: index 9, in the first Credits section beside the engine)
    'Live music: spessasynth by spessasus (github.com/spessasus/spessasynth_lib), Apache License 2.0.',
    // (Q350: index 10, in the music section: the area instruments)
    'The instruments other than the piano (the music changes instrument by area): FluidR3_GM soundfont, Copyright 2000-2002, 2008 Frank Wen, 2008 Toby Smithe, MIT License.',
  ],
  source: 'Source code',
  /** Q574: the row that opens this version's page of the developer diary (what changed, with screenshots). */
  diary: "What's new",
  /** A touch tap whose link the browser still blocked: the address to type (the tap itself was the gesture, so tapping again would not help). */
  blockedTouch: 'The browser did not open the link: {url}',
  padNote: 'If nothing opened (a pad press may not count as a click), tap or click the row.',
} as const

/** The About tab's text (Q646: one scrolled text; it used to be six pages turned by a Page row): its sections in order, each a heading and a few paragraphs (wrapped to the panel; `{version}` / `{build}` / `{date}` are filled by fillAbout). Any length: the text scrolls. */
export const ABOUT_SECTIONS: readonly { title: string; lines: readonly string[] }[] = [
  { title: ABOUT_TEXT.heading, lines: [ABOUT_TEXT.blurb, ABOUT_TEXT.version, SOURCE_URL] },
  { title: ABOUT_TEXT.creditsHeading, lines: [ABOUT_TEXT.credits[0], ABOUT_TEXT.credits[4], ABOUT_TEXT.credits[9]] },
  { title: `${ABOUT_TEXT.creditsHeading}: music`, lines: [ABOUT_TEXT.credits[1], ABOUT_TEXT.credits[5], ABOUT_TEXT.credits[6], ABOUT_TEXT.credits[10]] },
  { title: `${ABOUT_TEXT.creditsHeading}: art and sound`, lines: [ABOUT_TEXT.credits[2], ABOUT_TEXT.credits[3]] },
  { title: `${ABOUT_TEXT.creditsHeading}: fonts`, lines: [ABOUT_TEXT.credits[7], ABOUT_TEXT.credits[8]] },
]

export const fillAbout = (t: string, vars: Record<string, string>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m)

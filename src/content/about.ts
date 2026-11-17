// PLACEHOLDER (Q304): Pavel rewrites all text before launch. The words of the About panel (pause menu row About, src/ui/aboutPanel.ts) and of the
// "now playing" title on the pause screen (src/ui/nowPlaying.ts). Keep the ids; change the words freely. Links are not words: SOURCE_URL is the public code browser.
export const SOURCE_URL = 'https://code.fuzzyworld.net/shifting-sands/'

/** The music the game can play (Q333): the file stem in public/assets/music/ -> what the pause screen shows. The order is the playlist's (one after the other, then round again). */
export const TRACKS: Record<string, { title: string; composer: string }> = {
  reverie: { title: 'Rêverie', composer: 'Claude Debussy' },
  'beethoven-sonata17-adagio': { title: 'Sonata No. 17, Adagio', composer: 'Ludwig van Beethoven' },
}

export const ABOUT_TEXT = {
  nowPlaying: 'Now playing',
  heading: 'Shifting Sands',
  blurb: 'Sail a land ship across an endless desert of dunes, villages and trade routes.',
  /** `{version}` = package.json version, `{build}` = the git commit (+ '-dirty' for an uncommitted build), `{date}` = that commit's date. */
  version: 'Version {version}, build {build} ({date})',
  creditsHeading: 'Credits',
  credits: [
    'Made by Pavel Safronov, with Claude Code (Anthropic).',
    'Music: Claude Debussy, "Rêverie"; Ludwig van Beethoven, Piano Sonata No. 17, 2nd movement (Adagio), score by Stelios Samelis (Mutopia Project). All public domain, played with the FreePats Upright Piano KW soundfont (CC0).',
    '3D models, button glyphs, menu art, the menu font and menu sounds: Kenney (kenney.nl), CC0.',
    'Controller drawings: "Controller style 1, 3 and 5" by xUMR (OpenGameArt), CC BY 4.0.',
    'Engine: LittleJS by Frank Force (MIT).',
  ],
  source: 'Source code',
  close: 'Close',
  keysPad: '{cross}: source code · {circle}: close',
  keysKeyboard: 'Enter: source code · Esc / Backspace: close',
  padNote: 'If nothing opened (a pad press may not count as a click), tap or click Source code.',
} as const

export const fillAbout = (t: string, vars: Record<string, string>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m)

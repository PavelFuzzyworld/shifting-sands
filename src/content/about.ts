// PLACEHOLDER (Q304): Pavel rewrites all text before launch. The words of the pause menu's About tab (Q362, drawn by src/ui/pauseMenu.ts; it replaced the separate About pop-up) and of the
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
  /** A touch tap whose link the browser still blocked: the address to type (the tap itself was the gesture, so tapping again would not help). */
  blockedTouch: 'The browser did not open the link: {url}',
  padNote: 'If nothing opened (a pad press may not count as a click), tap or click Source code.',
} as const

/** The About tab's pages (a Page row turns them; ABOUT_PAGE_COUNT in src/sim/pauseMenu.ts is pinned to this length by a test). Each page is a title and a few lines (wrapped to the panel; `{version}` / `{build}` / `{date}` are filled by fillAbout). Keep a page to about 6 lines on a phone. */
export const ABOUT_PAGES: readonly { title: string; lines: readonly string[] }[] = [
  { title: ABOUT_TEXT.heading, lines: [ABOUT_TEXT.blurb, ABOUT_TEXT.version, SOURCE_URL] },
  { title: ABOUT_TEXT.creditsHeading, lines: [ABOUT_TEXT.credits[0], ABOUT_TEXT.credits[4]] },
  { title: `${ABOUT_TEXT.creditsHeading}: music`, lines: [ABOUT_TEXT.credits[1]] },
  { title: `${ABOUT_TEXT.creditsHeading}: art and sound`, lines: [ABOUT_TEXT.credits[2], ABOUT_TEXT.credits[3]] },
]

export const fillAbout = (t: string, vars: Record<string, string>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m)

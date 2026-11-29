// The Almanac's default pictures (Q576): one staged shot FROM THE GAME ("scene in the world": the thing where you meet it) per entry, the same for every player. They are BUILD OUTPUT
// (Pavel, 2026-11-21): `npm run build` bakes them (tools/bake-almanac.mjs, headless Chrome) into the git-ignored `.almanac/`, so they always show the latest version of the game and any
// that breaks fails the build. This module holds what the bake, the Vite plugin and the tests share: the STAGING table (tweak a shot here), the picture checks, the file mapping, the review
// page and the plugin. The game loads `assets/almanac/<id>.jpg` (src/ui/almanacPicture.ts); the review page is `almanac-pictures/` (what a deploy shows: open it after each one).
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import type { AlmanacId } from '../src/content/almanac.ts'
import { readLanguage, unmark } from './contentText.ts'

export interface Staging {
  /** The test scene (src/sim/testScenes.ts). */
  scene: string
  /** Seconds of the scene's script fast-forwarded before the shot. */
  adv: number
  /** The camera: yaw round from behind the ship (rad), pitch (rad), distance (m). */
  view?: [number, number, number]
  /** The clock, seconds into the day (the day is 480 s: sunrise ~26, noon ~150, sunset ~275; set after the script ran). */
  tod?: number
  /** A script run in the page (`s` = window.__spike) after the clock is set: it may set `f = [x, y, z]`, a world point the camera then orbits instead of the ship (the subject). */
  js?: string
  /** Milliseconds to let the frame settle (default 2500). */
  wait?: number
}

const NEAREST_PIRATE = `const q = s.sim(); const a = s.pirates().ships.sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0]; f = [a.x, s.shipPos().y, a.z]`
/** THE STAGING, one row per Almanac entry. Tweak a row, then `npm run bake:almanac -- <id>` and look at screenshots/almanac/ (or the review page). */
export const STAGING: Record<AlmanacId, Staging> = {
  villages: { scene: 'village-home', adv: 0, tod: 200, view: [2.2, 0.3, 70], wait: 5000 }, // the walls and houses from above, the dock outside
  marinas: { scene: 'marina-skiff', adv: 3, tod: 200, view: [2.4, 0.25, 24], js: `const m = s.marinas().list[0]; const k = s.marinaSkiff(0, 1, 'sail'); s.teleport(m.harbor.x, m.harbor.z, m.harbor.heading, false); f = [k.x, m.groundY + 0.8, k.z]`, wait: 3500 }, // a sail boat lying at the end of the quay of the big houseboat village, the houseboats behind it and the ship at the berth (screenshots/q238)
  pirates: { scene: 'battle-approach', adv: 2, tod: 280, view: [1.57, 0.25, 35], js: NEAREST_PIRATE }, // a black-sailed pirate with its cargo, dusk
  pirateLine: { scene: 'pirate-line', adv: 2, tod: 190, view: [0, 0.16, 75], wait: 600, js: `const q = s.sim(); for (let i = 0; i < Math.min(5, s.pirates().ships.length); i++) s.placePirate(i, q.x - 85 - Math.abs(i - 2) * 6, q.z + (i - 2) * 38, -1.57, 'patrol'); f = [q.x - 85, s.shipPos().y + 3, q.z]` }, // the five ships of the line drawn up abreast ahead of us (they are moved near: the world only streams the ground round the ship)
  trains: { scene: 'train-runner', adv: 12, tod: 230, view: [-1.57, 0.25, 60], js: `const t = s.trains().trains[0]; f = [t.x, s.shipPos().y, t.z]` }, // the express crossing the dunes
  traders: { scene: 'fleet-harbor', adv: 6, tod: 210, view: [3.9, 0.2, 35], js: `const l = s.fleet().filter((x) => x.hull !== 'liner')[0]; f = [l.x, s.shipPos().y, l.z]` }, // a tug at the dock
  liners: { scene: 'liner-anchorage', adv: 40, tod: 220, view: [2.4, 0.15, 40], js: `const l = s.fleet().find((x) => x.hull === 'liner'); f = [l.x, s.shipPos().y + 4, l.z]` }, // the liner at its anchorage, close
  skiffs: { scene: 'skiffs', adv: 6, tod: 210, view: [1.2, 0.25, 14], js: `const q = s.sim(); const k = s.fleet().filter((x) => ['sail', 'fishing', 'row', 'speed', 'canoe'].includes(x.hull)).sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0]; if (k) f = [k.x, k.y, k.z]` }, // the nearest skiff by itself (a fishing boat off the village wall)
  ghost: { scene: 'ghost-ship', adv: 5, view: [2.4, 0.2, 35], js: `const g = s.ghostNow(); if (g) f = [g.x, s.shipPos().y, g.z]` }, // the pale ship at midnight
  cats: { scene: 'cat-fight', adv: 7, tod: 235, view: [3.14, 0.12, 9], js: `const q = s.sim(); const a = s.animals().cats.filter((c) => Math.hypot(c.x - q.x, c.z - q.z) < 300)[0]; f = [a.x, s.shipPos().y, a.z]` }, // lions, the ship far behind
  housecats: { scene: 'housecats', adv: 6, tod: 200, view: [0.6, 0.75, 7], wait: 4000, js: `const g = s.pets().groups[0]; const y = s.groundCheck(g.x, g.z).exact; f = [g.x, y + 0.5, g.z]` }, // the cats of Harold's village on the pad outside the gate, from above
  herds: { scene: 'herd', adv: 4, tod: 235, view: [3.14, 0.1, 12], js: `const q = s.sim(); const h = s.animals().herds.sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0]; f = [h.x, s.shipPos().y, h.z]` }, // cows grazing
  sandfish: { scene: 'sandfish', adv: 8, tod: 235, view: [2.4, 0.2, 9], wait: 150, js: `let best = 0; for (let n = 0; n < 3000; n++) { s.advance(0.05); const lf = (s.animals().fish || []).filter((x) => x.leap >= 0.15); if (lf.length > best || (best === 0 && lf.length)) { best = lf.length; f = [lf.reduce((a, x) => a + x.x, 0) / lf.length, s.shipPos().y + 1, lf.reduce((a, x) => a + x.z, 0) / lf.length] } if (best >= 3) break }` }, // the school: the sim is stepped until three fish are in the air at once (or the most there are), the camera holds on their middle
  storms: { scene: 'storm-wall', adv: 1, tod: 150, view: [0, 0.12, 60], wait: 5000 }, // Q580: the WALL seen from outside, a grown storm 200 m ahead over thin dust (it is drawn on a sphere inside the fog, in its own browns; before Q558 S1 it was fog-coloured and did not read in a picture)
  races: { scene: 'race-start', adv: 2, tod: 200, view: [2.6, 0.22, 24], js: `const c = s.race().courses.find((x) => x.vi === 1); const m = c.marks[0]; f = [m.x, s.groundCheck(m.x, m.z).exact + 4, m.z]`, wait: 3500 }, // the checkered start gate standing in the sand with its arrow, the ship coming up to it (a race armed)
  finds: { scene: 'find-chest', adv: 3, view: [0.9, 0.3, 3.5], js: `const q = s.sim(); const c = s.findsNow().sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0]; f = [c.x, s.groundCheck(c.x, c.z).exact + 0.4, c.z]` }, // a chest half buried in the sand, close, from the side so the ship stays behind the camera (the focus is set on the ground there)
}

/** The picture size, and the size the blank check looks at (a small copy). */
export const PICTURE = { w: 640, h: 400, checkW: 64, checkH: 40 }
/** The folder the bake writes (git-ignored) and the folder inside the build / dev URL space the pictures are served under. */
export const ALMANAC_DIR = '.almanac'
export const pictureFileName = (id: string): string => `assets/almanac/${id}.jpg`

/** Is this picture (RGBA pixels, `n` of them) nearly blank? A scene that failed to draw is one flat colour or a plain gradient: the luminance has almost no spread, or one coarse colour (3 bits a channel) holds most pixels. Returns the reason, or undefined when it is fine. */
export function blankReason(rgba: ArrayLike<number>): string | undefined {
  const n = Math.floor(rgba.length / 4)
  if (n === 0) return 'the picture has no pixels'
  let sum = 0, sum2 = 0
  const bins = new Map<number, number>()
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4]!, g = rgba[i * 4 + 1]!, b = rgba[i * 4 + 2]!, l = 0.299 * r + 0.587 * g + 0.114 * b
    sum += l; sum2 += l * l
    const k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
    bins.set(k, (bins.get(k) ?? 0) + 1)
  }
  const mean = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean)), top = Math.max(...bins.values()) / n
  if (sd < 8) return `almost blank (the brightness hardly varies: spread ${sd.toFixed(1)})`
  if (top > 0.9) return `almost blank (${Math.round(top * 100)}% of it is one colour)`
  return undefined
}

/** The pictures a folder holds: for each entry id whose `<id>.jpg` is in `files` (names), its file and the name it gets in the build. Ids without a file are left out. */
export function pictureAssets(files: readonly string[], ids: readonly string[] = Object.keys(STAGING)): { id: string; file: string; fileName: string }[] {
  return ids.filter((id) => files.includes(`${id}.jpg`)).map((id) => ({ id, file: `${id}.jpg`, fileName: pictureFileName(id) }))
}

export interface Manifest { version: string; build: string; baked: string; /** When each picture was last baked (a partial bake keeps the older ones' stamps). */ pictures?: Record<string, string> }
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The review page `almanac-pictures/`: every entry's title and picture (or a note that it is missing), the game version and when it was baked. The pictures are at `../assets/almanac/`. */
export function renderReview(have: ReadonlySet<string>, m: Manifest | undefined): string {
  // Q776: the titles straight from the YAML, not through src/content/almanac.ts: the Vite config loads this file, and a config that imports the generated text restarts the dev server on every YAML save.
  const ALMANAC_TEXT = ((unmark(readLanguage('en')) as { almanac: unknown }).almanac as { entries: Record<AlmanacId, { title: string }> }).entries
  const cards = (Object.keys(STAGING) as AlmanacId[]).map((id) => `<figure><h2>${esc(ALMANAC_TEXT[id].title)} <small>${esc(id)}</small></h2>${have.has(id) ? `<img src="../${pictureFileName(id)}" width="640" height="400" alt="${esc(ALMANAC_TEXT[id].title)}">` : '<p class="miss">No picture baked.</p>'}<figcaption>scene <code>${esc(STAGING[id].scene)}</code>${m?.pictures?.[id] ? `, baked ${esc(m.pictures[id]!)}` : ''}</figcaption></figure>`).join('\n')
  const meta = m ? `Version ${esc(m.version)} (build ${esc(m.build)}), last bake ${esc(m.baked)}.` : 'Not baked (run <code>npm run bake:almanac</code>).'
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shifting Sands Almanac pictures</title><style>
body{margin:0;background:#1d1a16;color:#eadfc8;font:16px/1.5 system-ui,sans-serif}main{max-width:1400px;margin:0 auto;padding:16px}a{color:#e8b04a}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}figure{margin:0;background:#2b261f;border-radius:8px;padding:12px}h2{margin:0 0 8px;font-size:1.1rem}small{opacity:.6;font-weight:400}
img{width:100%;height:auto;border-radius:4px;display:block}figcaption{opacity:.7;font-size:.85rem;margin-top:6px}.miss{color:#f08060}code{font-size:.9em}
</style></head><body><main><p><a href="../">Play the game</a></p><h1>Almanac pictures</h1><p>${meta} Each is a shot from the game itself, made at build time.</p><div class="grid">
${cards}
</div></main></body></html>
`
}

export const readManifest = (dir: string): Manifest | undefined => { try { return JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest } catch { return undefined } }

/** The Vite plugin: emits the baked pictures at assets/almanac/<id>.jpg and the review page almanac-pictures/index.html into the build, and serves both from `dir` in dev. A missing picture is not an error here (the game then shows its text full width; the bake is what fails the build). */
export function almanacPictures(dir: string, opts: { review?: boolean } = {}): Plugin {
  const review = opts.review ?? true // (the itch build ships the pictures only, not the review page)
  let base = '/'
  const have = (): string[] => Object.keys(STAGING).filter((id) => existsSync(join(dir, `${id}.jpg`)))
  return {
    name: 'shift-almanac-pictures',
    configResolved(c) { base = c.base },
    generateBundle() {
      const all = pictureAssets(have().map((id) => `${id}.jpg`))
      for (const p of all) this.emitFile({ type: 'asset', fileName: p.fileName, source: readFileSync(join(dir, p.file)) })
      if (review) this.emitFile({ type: 'asset', fileName: 'almanac-pictures/index.html', source: renderReview(new Set(all.map((p) => p.id)), readManifest(dir)) })
      if (all.length < Object.keys(STAGING).length) this.warn(`shift-almanac-pictures: ${all.length} of ${Object.keys(STAGING).length} pictures baked (npm run bake:almanac)`)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0]!, root = base.replace(/\/$/, '')
        if (url === `${root}/almanac-pictures`) { res.statusCode = 302; res.setHeader('Location', `${root}/almanac-pictures/`); res.end(); return }
        if (url === `${root}/almanac-pictures/`) { res.setHeader('Content-Type', 'text/html'); res.end(renderReview(new Set(have()), readManifest(dir))); return }
        const m = new RegExp(`^${root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/assets/almanac/(\\w+)\\.jpg$`).exec(url)
        const file = m && (Object.keys(STAGING) as string[]).includes(m[1]!) ? join(dir, `${m[1]}.jpg`) : undefined
        if (file && existsSync(file) && statSync(file).isFile()) { res.setHeader('Content-Type', 'image/jpeg'); res.setHeader('Cache-Control', 'no-cache'); res.end(readFileSync(file)); return }
        next()
      })
    },
  }
}

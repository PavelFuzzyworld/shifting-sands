// The developer diary (Q574, Pavel 2026-11-21: "every tagged version release should include a webpage that shows all the changes, with screenshots and explanations
// ... they will act as a developer diary"): one page per release, written in docs/releases/<version>.md (front matter + a small Markdown subset), its pictures in
// docs/releases/<version>/. The Vite plugin below builds them into the site at releases/ (an index of every release, newest first, and releases/<version>/), and the
// dev server serves the same pages, so `fw deploy --ref vX.Y.Z` ships the diary with the game. Written by Claude, in the developer's own voice (Pavel, 2026-11-21: "it's a developer diary and you're the developer"). Pure functions (no Vite) are exported for test/diary.test.ts.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import type { Plugin } from 'vite'

export interface DiaryEntry {
  version: string
  date: string
  title: string
  /** The Markdown body (after the front matter). */
  body: string
}

/** Parses one release file: `---` front matter (version, date, title) and the body. Throws on a missing version / date / title (the build must not ship a broken page). */
export function parseEntry(text: string, file = 'release'): DiaryEntry {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
  if (!m) throw new Error(`${file}: no front matter (--- ... ---)`)
  const meta: Record<string, string> = {}
  for (const line of m[1]!.split(/\r?\n/)) { const kv = /^(\w+):\s*(.*)$/.exec(line.trim()); if (kv) meta[kv[1]!] = kv[2]!.trim() }
  for (const k of ['version', 'date', 'title']) if (!meta[k]) throw new Error(`${file}: front matter needs '${k}'`)
  if (!/^\d+\.\d+\.\d+$/.test(meta.version!)) throw new Error(`${file}: version '${meta.version}' is not X.Y.Z`)
  return { version: meta.version!, date: meta.date!, title: meta.title!, body: m[2]! }
}

/** Newest version first (semver order, not text order: 0.10.0 after 0.9.0). */
export const byVersionDesc = (a: DiaryEntry, b: DiaryEntry): number => {
  const pa = a.version.split('.').map(Number), pb = b.version.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pb[i]! - pa[i]!
  return 0
}

export const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Inline Markdown: `code`, **bold**, *italic*, [text](url). Everything else is escaped text. */
export function inline(s: string): string {
  let out = ''
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0, m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    out += esc(s.slice(last, m.index))
    if (m[1] !== undefined) out += `<code>${esc(m[1])}</code>`
    else if (m[2] !== undefined) out += `<strong>${inline(m[2])}</strong>`
    else if (m[3] !== undefined) out += `<em>${inline(m[3])}</em>`
    else out += `<a href="${esc(m[5]!)}">${inline(m[4]!)}</a>`
    last = re.lastIndex
  }
  return out + esc(s.slice(last))
}

/** Block Markdown: `#`..`###` headings, paragraphs (lines joined), `- ` lists, and a line that is only `![caption](path)` = a figure with its caption.
 *  `img(path)` maps a picture's path (relative to docs/releases/) to the page's URL for it. */
export function renderMarkdown(md: string, img: (path: string) => string = (p) => p): string {
  const html: string[] = []
  let para: string[] = [], list: string[] = []
  const flush = (): void => {
    if (para.length) { html.push(`<p>${inline(para.join(' '))}</p>`); para = [] }
    if (list.length) { html.push(`<ul>${list.map((li) => `<li>${inline(li)}</li>`).join('')}</ul>`); list = [] }
  }
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) { flush(); continue }
    const h = /^(#{1,3})\s+(.*)$/.exec(line)
    if (h) { flush(); const n = h[1]!.length + 1; html.push(`<h${n}>${inline(h[2]!)}</h${n}>`); continue } // (# = h2: the page title is the h1)
    const f = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line)
    if (f) { flush(); html.push(`<figure><img src="${esc(img(f[2]!))}" alt="${esc(f[1]!)}" loading="lazy"><figcaption>${inline(f[1]!)}</figcaption></figure>`); continue }
    const li = /^[-*]\s+(.*)$/.exec(line)
    if (li) { if (para.length) { html.push(`<p>${inline(para.join(' '))}</p>`); para = [] } list.push(li[1]!); continue }
    if (list.length && /^\s{2,}/.test(raw)) { list[list.length - 1] += ' ' + line; continue } // (a list item's continuation line)
    if (list.length) flush()
    para.push(line)
  }
  flush()
  return html.join('\n')
}

const STYLE = `
:root{--bg:#f4ecdc;--panel:#fbf6ec;--ink:#2e2418;--muted:#6f5f49;--line:#dccbaa;--accent:#a4532b}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#1d1813;--panel:#27201a;--ink:#efe5d3;--muted:#b3a189;--line:#43382c;--accent:#e08a5a}}
:root[data-theme="dark"]{--bg:#1d1813;--panel:#27201a;--ink:#efe5d3;--muted:#b3a189;--line:#43382c;--accent:#e08a5a}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 Georgia,'Iowan Old Style','Palatino Linotype',serif}
main{max-width:760px;margin:0 auto;padding:32px 16px 64px}
header.top{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:10px;margin-bottom:24px;font-family:system-ui,sans-serif;font-size:15px}
header.top a{color:var(--accent);text-decoration:none} header.top a:hover{text-decoration:underline}
h1{font-size:2em;line-height:1.2;margin:.2em 0 .1em} h2{font-size:1.4em;margin:1.8em 0 .4em;border-bottom:1px solid var(--line);padding-bottom:.2em} h3{font-size:1.15em;margin:1.4em 0 .3em}
.meta{color:var(--muted);font-family:system-ui,sans-serif;font-size:15px;margin:0 0 1.2em}
figure{margin:1.2em 0;background:var(--panel);border:1px solid var(--line);border-radius:8px;overflow:hidden}
figure img{display:block;width:100%;height:auto}
figcaption{padding:8px 12px;color:var(--muted);font-size:15px;font-family:system-ui,sans-serif}
a{color:var(--accent)} code{font-family:ui-monospace,Menlo,monospace;font-size:.88em;background:var(--panel);border:1px solid var(--line);border-radius:4px;padding:0 4px}
ul{padding-left:1.3em} li{margin:.2em 0}
ol.releases{list-style:none;padding:0;margin:0} ol.releases li{border:1px solid var(--line);background:var(--panel);border-radius:8px;margin:0 0 12px}
ol.releases a{display:block;padding:12px 16px;color:var(--ink);text-decoration:none} ol.releases a:hover{border-color:var(--accent)}
ol.releases .v{font-family:system-ui,sans-serif;font-weight:600;color:var(--accent)} ol.releases .d{color:var(--muted);font-family:system-ui,sans-serif;font-size:14px;margin-left:8px}
ol.releases .t{display:block;font-size:1.1em;margin-top:2px}
nav.pn{display:flex;justify-content:space-between;gap:12px;margin-top:40px;border-top:1px solid var(--line);padding-top:12px;font-family:system-ui,sans-serif;font-size:15px}
nav.pn a{color:var(--accent);text-decoration:none}
`

const shell = (title: string, desc: string, body: string): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><style>${STYLE}</style></head>
<body><main>${body}</main></body></html>
`

/** One release's page (at releases/<version>/: the game is two levels up, the index one). */
export function renderEntryPage(e: DiaryEntry, all: readonly DiaryEntry[]): string {
  const sorted = [...all].sort(byVersionDesc), i = sorted.findIndex((x) => x.version === e.version)
  const newer = i > 0 ? sorted[i - 1] : undefined, older = i >= 0 ? sorted[i + 1] : undefined
  const body = `<header class="top"><a href="../">Shifting Sands: developer diary</a><a href="../../">Play the game</a></header>
<h1>${esc(`Version ${e.version}: ${e.title}`)}</h1>
<p class="meta">Released ${esc(e.date)}</p>
${renderMarkdown(e.body, (p) => `../${p}`)}
<nav class="pn">${older ? `<a href="../${older.version}/">&larr; ${esc(older.version)}</a>` : '<span></span>'}${newer ? `<a href="../${newer.version}/">${esc(newer.version)} &rarr;</a>` : '<span></span>'}</nav>`
  return shell(`Shifting Sands ${e.version}`, `What changed in Shifting Sands ${e.version}: ${e.title}`, body)
}

/** The index: every release, newest first. */
export function renderIndex(all: readonly DiaryEntry[]): string {
  const rows = [...all].sort(byVersionDesc).map((e) => `<li><a href="${esc(e.version)}/"><span class="v">${esc(e.version)}</span><span class="d">${esc(e.date)}</span><span class="t">${esc(e.title)}</span></a></li>`).join('\n')
  const body = `<header class="top"><span>Shifting Sands</span><a href="../">Play the game</a></header>
<h1>Developer diary</h1>
<p class="meta">Every release, with pictures of what changed.</p>
<ol class="releases">${rows}</ol>`
  return shell('Shifting Sands diary', 'Shifting Sands developer diary: every release with pictures of what changed.', body)
}

/** Every picture path a page uses (relative to docs/releases/). */
export const picturesOf = (e: DiaryEntry): string[] => [...e.body.matchAll(/^\s*!\[[^\]]*\]\(([^)\s]+)\)\s*$/gm)].map((m) => m[1]!)

/** Reads docs/releases/*.md. */
export function loadEntries(dir: string): DiaryEntry[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').map((f) => {
    const e = parseEntry(readFileSync(join(dir, f), 'utf8'), f)
    if (f !== `${e.version}.md`) throw new Error(`${f}: the file must be named after its version (${e.version}.md)`)
    return e
  })
}

const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }

/** The Vite plugin: emits releases/ into the build and serves it in dev. A picture a page names that is missing fails the build. */
export function diary(dir: string): Plugin {
  let base = '/'
  return {
    name: 'shift-diary',
    configResolved(c) { base = c.base },
    generateBundle() {
      if (!existsSync(dir)) throw new Error(`shift-diary: no release pages folder at ${dir}`) // (a wrong path must not ship a game without its diary)
      const all = loadEntries(dir)
      if (!all.length) return
      this.emitFile({ type: 'asset', fileName: 'releases/index.html', source: renderIndex(all) })
      for (const e of all) {
        this.emitFile({ type: 'asset', fileName: `releases/${e.version}/index.html`, source: renderEntryPage(e, all) })
        for (const p of picturesOf(e)) {
          const file = join(dir, p)
          if (!existsSync(file)) throw new Error(`docs/releases/${e.version}.md: the picture ${p} is missing`)
          this.emitFile({ type: 'asset', fileName: `releases/${p}`, source: readFileSync(file) })
        }
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0]!, pre = `${base.replace(/\/$/, '')}/releases`
        if (url !== pre && !url.startsWith(pre + '/')) return next()
        const rest = url.slice(pre.length).replace(/^\/+/, '')
        try {
          const all = loadEntries(dir)
          if (rest === '' && url.endsWith('/')) { res.setHeader('Content-Type', 'text/html'); res.end(renderIndex(all)); return }
          if (!url.endsWith('/') && !extname(rest)) { res.statusCode = 302; res.setHeader('Location', url + '/'); res.end(); return } // (relative links need the slash)
          const page = /^(\d+\.\d+\.\d+)\/$/.exec(rest)
          if (page) { const e = all.find((x) => x.version === page[1]); if (e) { res.setHeader('Content-Type', 'text/html'); res.end(renderEntryPage(e, all)); return } res.statusCode = 404; res.end(`No diary page for ${page[1]} yet (docs/releases/${page[1]}.md)`); return } // (not the game's index.html fallback)
          const file = join(dir, rest)
          if (TYPES[extname(rest).toLowerCase()] && !rest.includes('..') && existsSync(file) && statSync(file).isFile()) { res.setHeader('Content-Type', TYPES[extname(rest).toLowerCase()]!); res.end(readFileSync(file)); return }
        } catch (err) { res.statusCode = 500; res.end(String(err)); return }
        next()
      })
    },
  }
}

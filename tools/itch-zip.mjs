// Q431: the itch.io HTML5 upload: zips dist-itch/ (made by `npm run build:itch`: relative base, no fuzzyworld plugin) with index.html at the
// zip's root, as itch wants, into dist-itch-zip/shifting-sands-<version>-html5.zip, and checks itch's limits (at most 1000 files, 500 MB
// unpacked, no file over 200 MB). Run: npm run itch:zip (builds first). Needs the `zip` command (macOS and most Linux have it).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const SRC = 'dist-itch', OUT = 'dist-itch-zip'
if (!existsSync(join(SRC, 'index.html'))) throw new Error(`${SRC}/index.html missing: run npm run build:itch first`)
const files = []
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.name === '.DS_Store' || e.name.startsWith('._')) continue; if (e.isDirectory()) walk(p); else files.push({ p, size: statSync(p).size }) } } // (macOS junk that public/ carries into the build stays out)
walk(SRC)
const total = files.reduce((a, f) => a + f.size, 0), biggest = files.reduce((a, f) => (f.size > a.size ? f : a), { p: '', size: 0 })
if (files.length > 1000) throw new Error(`${files.length} files: itch takes at most 1000`)
if (total > 500e6) throw new Error(`${(total / 1e6).toFixed(0)} MB unpacked: itch takes at most 500 MB`)
if (biggest.size > 200e6) throw new Error(`${biggest.p} is ${(biggest.size / 1e6).toFixed(0)} MB: itch takes at most 200 MB a file`)
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const zip = resolve(OUT, `shifting-sands-${version}-html5.zip`)
mkdirSync(OUT, { recursive: true }); rmSync(zip, { force: true })
const r = spawnSync('zip', ['-q', '-X', zip, '-@'], { cwd: SRC, input: files.map((f) => relative(SRC, f.p)).join('\n'), stdio: ['pipe', 'inherit', 'inherit'] }) // (exactly the checked list)
if (r.status !== 0) throw new Error('zip failed')
console.log(`${zip}: ${files.length} files, ${(total / 1e6).toFixed(1)} MB unpacked, ${(statSync(zip).size / 1e6).toFixed(1)} MB zipped`)

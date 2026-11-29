// Q776: the game's words live in YAML, one folder per language (src/content/text/<lang>/<area>.yaml). This compiles each language's folder into
// src/content/text/<lang>.gen.ts (a plain object, area -> the YAML's data), which the src/content/*.ts files import: plain TypeScript, so Node tools and the
// tests read it with no YAML loader. The .gen.ts files are committed; test/contentText.test.ts fails when one is stale (the plugin is off under vitest, so the
// test sees the committed file). Keep the Vite config from importing the generated text (tools/almanacPictures.ts reads the YAML itself): Vite restarts
// the dev server when a file its config imports changes.
//   node --experimental-strip-types --no-warnings tools/contentText.ts           regenerate
//   node --experimental-strip-types --no-warnings tools/contentText.ts --check   exit 1 if a .gen.ts is stale
// The Vite plugin `contentText()` regenerates at start and whenever a YAML file changes (the dev server then reloads the page with the new words).
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

export const TEXT_DIR = fileURLToPath(new URL('../src/content/text', import.meta.url))

/** The languages: every folder in src/content/text. */
export function languages(dir = TEXT_DIR): string[] {
  return readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory()).sort()
}

/** One language's words: { area: data } from <dir>/<lang>/<area>.yaml, areas in name order. */
export function readLanguage(lang: string, dir = TEXT_DIR): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const folder = join(dir, lang)
  for (const f of readdirSync(folder).filter((f) => f.endsWith('.yaml')).sort()) {
    const area = f.slice(0, -'.yaml'.length)
    try {
      out[area] = parse(readFileSync(join(folder, f), 'utf8'))
    } catch (e) {
      throw new Error(`${lang}/${f}: ${(e as Error).message}`)
    }
  }
  return out
}

/** The text of <lang>.gen.ts. */
export function genSource(lang: string, dir = TEXT_DIR): string {
  return `// GENERATED from src/content/text/${lang}/*.yaml by tools/contentText.ts. Do not edit: change the YAML (the dev server and \`npm run text\` regenerate this).\n`
    + `export default ${JSON.stringify(readLanguage(lang, dir), null, 2)}\n`
}

/** Writes every <lang>.gen.ts that changed; returns the stale ones (with `check`, writes nothing). */
export function generate(check = false, dir = TEXT_DIR): string[] {
  const stale: string[] = []
  for (const lang of languages(dir)) {
    const file = join(dir, `${lang}.gen.ts`)
    const src = genSource(lang, dir)
    if (existsSync(file) && readFileSync(file, 'utf8') === src) continue
    stale.push(`${lang}.gen.ts`)
    if (!check) writeFileSync(file, src)
  }
  return stale
}

/** Vite plugin: regenerate at start and on every YAML change under src/content/text. */
export function contentText() {
  return {
    name: 'shift-content-text',
    buildStart() { if (!process.env.VITEST) generate() },
    configureServer(server: { watcher: { add(p: string): void; on(e: string, f: (p: string) => void): void }; config: { logger: { error(m: string): void } } }) {
      if (process.env.VITEST) return
      server.watcher.add(TEXT_DIR)
      const onChange = (p: string): void => {
        if (!p.startsWith(TEXT_DIR + sep) || !p.endsWith('.yaml')) return
        try { generate() } catch (e) { server.config.logger.error(`[content text] ${(e as Error).message}`) }
      }
      for (const ev of ['add', 'change', 'unlink']) server.watcher.on(ev, onChange)
    },
  }
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const check = process.argv.includes('--check')
  const stale = generate(check)
  if (check && stale.length) { console.error(`stale: ${stale.join(', ')} (run npm run text)`); process.exit(1) }
  console.log(stale.length ? `${check ? 'stale' : 'wrote'}: ${stale.join(', ')}` : 'content text up to date')
}

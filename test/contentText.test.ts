// Q776: the words in src/content/text/<lang>/*.yaml, compiled to <lang>.gen.ts by tools/contentText.ts.
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDocument, visit } from 'yaml'
import { generate, languages, marked, readLanguage, TEXT_DIR, unmark } from '../tools/contentText.ts'
import EN from '../src/content/text/en.gen.ts'
import { ALMANAC_ORDER } from '../src/sim/almanac.ts'

/** Every leaf of a language's data, as [path, value]. */
function leaves(v: unknown, path = ''): [string, unknown][] {
  if (v && typeof v === 'object') {
    const kids = Object.entries(v)
    if (!kids.length) return [[path, 'EMPTY LIST OR SECTION']] // (fails the text checks below: an area or list left empty)
    return kids.flatMap(([k, c]) => leaves(c, path ? `${path}.${k}` : k))
  }
  return [[path, v]]
}
const placeholders = (s: string): string[] => [...new Set(s.match(/\{[a-zA-Z]+\}/g) ?? [])].sort()

describe('content text (YAML)', () => {
  it('every <lang>.gen.ts matches its YAML (run npm run text)', () => {
    expect(generate(true)).toEqual([])
  })

  it('English exists, and every value is text (YAML did not turn one into a number, true/false or nothing)', () => {
    expect(languages()).toContain('en')
    for (const lang of languages()) {
      for (const [path, v] of leaves(unmark(readLanguage(lang)))) {
        expect(typeof v, `${lang}: ${path}`).toBe('string')
        expect(v, `${lang}: ${path}: an empty list or section`).not.toBe('EMPTY LIST OR SECTION')
        expect((v as string).trim().length, `${lang}: ${path} is empty`).toBeGreaterThan(0)
      }
    }
  })

  it('no slips in how the YAML is written: long texts (>-) fold cleanly, asterisks sit tight against the words', () => {
    for (const lang of languages()) {
      for (const f of readdirSync(join(TEXT_DIR, lang)).filter((f) => f.endsWith('.yaml'))) {
        visit(parseDocument(readFileSync(join(TEXT_DIR, lang, f), 'utf8')), { Scalar(_k, n) {
          if (typeof n.value !== 'string') return
          const at = `${lang}/${f}: ${n.value.slice(0, 40)}`
          if (n.type === 'BLOCK_FOLDED') {
            expect(n.value.includes('\n\n'), `${at}: two blank lines in a row`).toBe(false)
            expect(/\n[ \t]/.test(n.value), `${at}: a line indented more than the rest (kept as it is, with its own line breaks)`).toBe(false)
            expect(n.value, `${at}: spaces at the start or end`).toBe(n.value.trim())
          }
          for (const p of n.value.split('\n')) {
            expect(/^\*\s/.test(p), `${at}: a space after the opening asterisk`).toBe(false)
            expect(/\s\*$/.test(p), `${at}: a space before the closing asterisk`).toBe(false)
          }
        } })
      }
    }
  })

  it('a translation has the same ids as English and the same {placeholders} in each', () => {
    const en = new Map(leaves(readLanguage('en')))
    for (const lang of languages().filter((l) => l !== 'en')) {
      const tr = new Map(leaves(readLanguage(lang)))
      expect([...tr.keys()].sort(), lang).toEqual([...en.keys()].sort())
      for (const [path, v] of tr) expect(placeholders(v as string), `${lang}: ${path}`).toEqual(placeholders(en.get(path) as string))
    }
  })

  it("Claude's words are marked with asterisks in the YAML; the game's text never has one", () => {
    expect(unmark({ a: '*Villages*', b: ['*x* y'], c: { d: 'Pavel\'s' } })).toEqual({ a: 'Villages', b: ['x y'], c: { d: 'Pavel\'s' } })
    expect(JSON.stringify(EN)).not.toContain('*')
    const m = marked('en')
    expect(m.map((r) => r.area)).toContain('almanac')
    for (const r of m) expect(r.marked).toBeLessThanOrEqual(r.of)
  })

  it('lists the game counts on: four medal names, every About credit', async () => {
    const { MEDAL_NAMES } = await import('../src/content/races.ts')
    expect(MEDAL_NAMES).toHaveLength(4)
    const { ABOUT_TEXT, ABOUT_SECTIONS } = await import('../src/content/about.ts')
    expect(ABOUT_TEXT.credits).toHaveLength(11) // (about.ts's credit(i) reads 0..10; a lost one would leave an empty paragraph)
    for (const sec of ABOUT_SECTIONS) for (const line of sec.lines) expect(line.trim().length, sec.title).toBeGreaterThan(0)
  })

  it('almanac: one entry per Almanac id, no misspelt extras', () => {
    expect(Object.keys(EN.almanac.entries).sort()).toEqual([...ALMANAC_ORDER].sort())
  })
})

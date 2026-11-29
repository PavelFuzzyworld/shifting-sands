// Q776: the words in src/content/text/<lang>/*.yaml, compiled to <lang>.gen.ts by tools/contentText.ts.
import { describe, expect, it } from 'vitest'
import { generate, languages, marked, readLanguage, unmark } from '../tools/contentText.ts'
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

  it('English exists, and every value is text (YAML did not turn one into a number, true/false or empty)', () => {
    expect(languages()).toContain('en')
    for (const lang of languages()) {
      for (const [path, v] of leaves(unmark(readLanguage(lang)))) { // (the text the game shows: a '* Villages*' slip leaves a space)
        expect(typeof v, `${lang}: ${path}`).toBe('string')
        const t = v as string
        expect(t.trim().length, `${lang}: ${path} is empty`).toBeGreaterThan(0)
        expect(t, `${lang}: ${path}: an empty list or section`).not.toBe('EMPTY LIST OR SECTION')
        // folded-block slips: two blank lines (an empty paragraph), an indented line (kept as it is, with its own line breaks), spaces at an end
        expect(t.includes('\n\n'), `${lang}: ${path}: two blank lines in a row`).toBe(false)
        expect(/\n[ \t]/.test(t), `${lang}: ${path}: a line starts with spaces (indented more than the rest)`).toBe(false)
        expect(t, `${lang}: ${path}: spaces at the start or end`).toBe(t.trim())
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

  it('almanac: one entry per Almanac id, no misspelt extras', () => {
    expect(Object.keys(EN.almanac.entries).sort()).toEqual([...ALMANAC_ORDER].sort())
  })
})

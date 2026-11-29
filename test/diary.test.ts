// The developer diary (Q574): release pages from docs/releases/<version>.md (tools/diary.ts).
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'
import { byVersionDesc, inline, loadEntries, parseEntry, picturesOf, renderEntryPage, renderIndex, renderMarkdown, type DiaryEntry } from '../tools/diary.ts'

const DIR = fileURLToPath(new URL('../docs/releases', import.meta.url))
const entry = (version: string, body = ''): DiaryEntry => ({ version, date: '2026-11-21', title: `T ${version}`, body })

describe('diary', () => {
  it('parses the front matter and refuses a broken one', () => {
    const e = parseEntry('---\nversion: 0.4.0\ndate: 2026-11-20\ntitle: Sea fights\n---\nHello\n')
    expect(e).toEqual({ version: '0.4.0', date: '2026-11-20', title: 'Sea fights', body: 'Hello\n' })
    expect(() => parseEntry('no front matter')).toThrow()
    expect(() => parseEntry('---\nversion: 0.4\ndate: x\ntitle: y\n---\n')).toThrow(/X.Y.Z/)
    expect(() => parseEntry('---\nversion: 0.4.0\ntitle: y\n---\n')).toThrow(/date/)
  })

  it('has a page for the current package.json version (the in-game What\'s new row links it on GitHub)', () => {
    const { version } = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { version: string }
    expect(existsSync(join(DIR, `${version}.md`))).toBe(true)
  })

  it('orders versions as numbers, newest first', () => {
    expect(['0.9.0', '0.10.0', '0.2.1', '0.2.0'].map((v) => entry(v)).sort(byVersionDesc).map((e) => e.version)).toEqual(['0.10.0', '0.9.0', '0.2.1', '0.2.0'])
  })

  it('renders the Markdown subset and escapes HTML', () => {
    expect(inline('a <b> **bold** *it* `x<y` [link](https://e.x)')).toBe('a &lt;b&gt; <strong>bold</strong> <em>it</em> <code>x&lt;y</code> <a href="https://e.x">link</a>')
    const html = renderMarkdown('# Fights\nOne\ntwo\n\n- a\n- b\n  more\n\n![The aim panel](0.4.0/aim.jpg)\n\nend', (p) => `../${p}`)
    expect(html).toContain('<h2>Fights</h2>')
    expect(html).toContain('<p>One two</p>')
    expect(html).toContain('<ul><li>a</li><li>b more</li></ul>')
    expect(html).toContain('<figure><img src="../0.4.0/aim.jpg" alt="The aim panel" loading="lazy"><figcaption>The aim panel</figcaption></figure>')
    expect(html).toContain('<p>end</p>')
  })

  it('pages link to their neighbours, the index lists all', () => {
    const all = [entry('0.1.0'), entry('0.2.0', '![p](0.2.0/a.jpg)'), entry('0.3.0')]
    const mid = renderEntryPage(all[1]!, all)
    expect(mid).toContain('href="../0.1.0/"')
    expect(mid).toContain('href="../0.3.0/"')
    const idx = renderIndex(all)
    expect(idx.indexOf('0.3.0/')).toBeLessThan(idx.indexOf('0.1.0/'))
    expect(picturesOf(all[1]!)).toEqual(['0.2.0/a.jpg'])
  })

  it('every release file in docs/releases parses, is named after its version, and its pictures exist', () => {
    const all = loadEntries(DIR)
    expect(all.length).toBeGreaterThan(0)
    for (const e of all) for (const p of picturesOf(e)) expect(existsSync(join(DIR, p)), `${e.version}: ${p}`).toBe(true)
  })

  it('the version in package.json has a page (the pause menu\'s What\'s new row links to it)', () => {
    const { version } = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { version: string }
    expect(loadEntries(DIR).map((e) => e.version), `docs/releases/${version}.md`).toContain(version)
  })

  it('every release tag has a diary page (Q574: each tagged release includes one)', () => {
    let tags: string[] = []
    try { tags = execSync('git tag --list "v*"', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n').map((t) => t.trim().slice(1)).filter((v) => /^\d+\.\d+\.\d+$/.test(v) && v !== '0.0.1') } catch { return } // (no git: nothing to check; 0.0.1 = the M0 scaffold, before releases)
    const have = new Set(loadEntries(DIR).map((e) => e.version))
    for (const v of tags) expect(have.has(v), `docs/releases/${v}.md`).toBe(true)
  })
  it('docs/releases/README.md lists every release page with its date and title (Pavel 2026-11-28)', () => {
    const readme = readFileSync(join(DIR, 'README.md'), 'utf8')
    for (const e of loadEntries(DIR)) expect(readme).toContain(`- **[${e.version}](${e.version}.md)** · ${e.date} · ${e.title}\n`)
  })
})

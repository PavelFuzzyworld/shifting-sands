// Q576: the Almanac's baked pictures (tools/almanacPictures.ts): the staging covers every entry, the blank-picture check, the plugin's file mapping, the review page.
import { describe, expect, it } from 'vitest'
import { ALMANAC_ORDER } from '../src/sim/almanac.ts'
import { sceneByName } from '../src/sim/testScenes.ts'
import { blankReason, pictureAssets, pictureFileName, renderReview, STAGING } from '../tools/almanacPictures.ts'

const flat = (n: number, rgb: [number, number, number]): number[] => Array.from({ length: n }, () => [...rgb, 255]).flat()

describe('the staging table', () => {
  it('covers every Almanac entry, and only those', () => { expect(Object.keys(STAGING).sort()).toEqual([...ALMANAC_ORDER].sort()) })
  it('names real test scenes', () => { for (const [id, st] of Object.entries(STAGING)) expect(sceneByName(st.scene), `${id}: ${st.scene}`).toBeDefined() })
})

describe('blankReason', () => {
  it('a flat colour is blank', () => { expect(blankReason(flat(2560, [200, 180, 120]))).toMatch(/blank/) })
  it('no pixels is reported', () => { expect(blankReason([])).toMatch(/no pixels/) })
  it('one colour with a few specks is still blank', () => {
    const px = flat(2560, [200, 180, 120]); for (let i = 0; i < 40; i++) { px[i * 4] = 30; px[i * 4 + 1] = 30; px[i * 4 + 2] = 30 }
    expect(blankReason(px)).toMatch(/blank/)
  })
  it('a picture with a dark subject on a pale ground is fine', () => {
    const px = flat(2560, [220, 200, 150]); for (let i = 0; i < 900; i++) { px[i * 4] = 60; px[i * 4 + 1] = 40; px[i * 4 + 2] = 30 }
    expect(blankReason(px)).toBeUndefined()
  })
  it('a smooth gradient with no subject is flagged only when its spread is tiny', () => {
    const px: number[] = []; for (let i = 0; i < 2560; i++) { const v = 100 + (i / 2560) * 4; px.push(v, v, v, 255) }
    expect(blankReason(px)).toMatch(/blank/)
  })
})

describe('the plugin\'s file mapping', () => {
  it('maps <id>.jpg to assets/almanac/<id>.jpg, only for known entries that exist', () => {
    const a = pictureAssets(['cats.jpg', 'storms.jpg', 'manifest.json', 'stray.jpg'])
    expect(a).toEqual([{ id: 'cats', file: 'cats.jpg', fileName: 'assets/almanac/cats.jpg' }, { id: 'storms', file: 'storms.jpg', fileName: 'assets/almanac/storms.jpg' }])
    expect(pictureFileName('herds')).toBe('assets/almanac/herds.jpg')
    expect(pictureAssets([])).toEqual([])
  })
})

describe('the review page', () => {
  it('lists every entry with its picture or a missing note, and the version and bake time', () => {
    const html = renderReview(new Set(['cats']), { version: '0.5.0', build: 'abc123', baked: '2026-11-21 12:00' })
    expect(html).toContain('src="../assets/almanac/cats.jpg"')
    expect(html).not.toContain('src="../assets/almanac/herds.jpg"')
    expect((html.match(/No picture baked/g) ?? []).length).toBe(ALMANAC_ORDER.length - 1)
    expect(html).toContain('0.5.0'); expect(html).toContain('abc123'); expect(html).toContain('2026-11-21 12:00')
    expect(renderReview(new Set(), undefined)).toContain('Not baked')
    expect(html, "the titles without the YAML's asterisks (Claude's words, Q776)").not.toContain('*')
  })
})

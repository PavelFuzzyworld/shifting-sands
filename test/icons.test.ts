// The UI's picture icons (Q433): every icon file ships, and the angle helper turns an up-pointing icon the right way.
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Color } from 'littlejsengine'
import { ICON_FILES, angleTo, iconColour } from '../src/ui/icons.ts'

describe('UI icons', () => {
  it('every icon file is in public/assets/ui-icons/ (tools/copy-assets.mjs copies them)', () => {
    for (const [id, f] of Object.entries(ICON_FILES)) expect(existsSync(`public/assets/ui-icons/${f}.png`), id).toBe(true)
  })

  it('tools/copy-assets.mjs lists every icon file (in one of its ICON_* lists)', () => {
    const src = readFileSync('tools/copy-assets.mjs', 'utf8')
    const listed = [...src.matchAll(/^const ICON_\w+ = \[([^\]]*)\]/gm)].flatMap((m) => [...m[1]!.matchAll(/'([^']+)'/g)].map((q) => q[1]))
    for (const f of Object.values(ICON_FILES)) expect(listed, f).toContain(f)
  })

  it('iconColour: a Color loses its alpha, a CSS string passes, undefined stays', () => {
    expect(iconColour(new Color(1, 0, 0, 0.5))).toBe('#ff0000')
    expect(iconColour('#123')).toBe('#123')
    expect(iconColour(undefined)).toBeUndefined()
  })

  it('angleTo: up stays, right is a quarter turn clockwise, down a half turn', () => {
    expect(angleTo(0, -1)).toBeCloseTo(0)
    expect(angleTo(1, 0)).toBeCloseTo(Math.PI / 2)
    expect(Math.abs(angleTo(0, 1))).toBeCloseTo(Math.PI)
  })
})

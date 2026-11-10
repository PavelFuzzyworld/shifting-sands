import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// src/sim is pure: no engine, no DOM, no imports from the presentation layers.
describe('architecture', () => {
  it('src/sim imports nothing from the engine or the view layers', () => {
    for (const f of readdirSync('src/sim').filter((n) => n.endsWith('.ts'))) {
      const text = readFileSync(`src/sim/${f}`, 'utf8')
      expect(text, f).not.toMatch(/from\s+['"]littlejsengine['"]/)
      expect(text, f).not.toMatch(/from\s+['"]\.\.\/(render|ui|input|audio|dev)\//)
      expect(text, f).not.toMatch(/\b(document|window)\./)
    }
  })
})

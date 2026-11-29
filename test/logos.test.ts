// Sail logos (Q366): village logos are distinct, the player's choices never clash with a village's, the save round-trips, and every icon file ships.
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COLOUR_NAMES, ICON_NAMES } from '../src/content/logo.ts'
import { statusLines, type VillageInfo } from '../src/sim/villageMenu.ts'
import { parentScreen, screenChoices } from '../src/sim/visit.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { LOGO_COLOURS, LOGO_ICONS, cycleLogo, decodePlayerLogo, defaultPlayerLogo, encodePlayerLogo, fixPlayerLogo, playerColours, playerIcons, villageLogos } from '../src/sim/logos.ts'

const group = (i: number): string => LOGO_ICONS[i]!.group

describe('sail logos', () => {
  it('every icon file is in public/assets/logos/ (tools/copy-assets.mjs copies them)', () => {
    for (const ic of LOGO_ICONS) expect(existsSync(`public/assets/logos/${ic.id}.png`), ic.id).toBe(true)
  })

  it('villages get distinct colours and icon groups, fixed by the seed', () => {
    for (const seed of [1, 7, 42, 1234567]) {
      const l = villageLogos(seed, 6)
      expect(new Set(l.map((x) => x.colour)).size).toBe(6)
      expect(new Set(l.map((x) => group(x.icon))).size).toBe(6)
      expect(villageLogos(seed, 6)).toEqual(l)
    }
  })

  it('the player can never pick a village colour or an icon of a village group, and cycling stays inside the allowed lists', () => {
    const v = villageLogos(42, 6), icons = playerIcons(v), colours = playerColours(v)
    expect(colours.length).toBe(LOGO_COLOURS.length - 6)
    expect(icons.length).toBeGreaterThan(10)
    for (const i of icons) expect(v.some((x) => group(x.icon) === group(i))).toBe(false)
    let l = defaultPlayerLogo(42, v)
    expect(icons).toContain(l.icon)
    expect(colours).toContain(l.colour)
    const seen = new Set<number>()
    for (let k = 0; k < icons.length; k++) { l = cycleLogo(l, 'icon', 1, v); seen.add(l.icon) }
    expect(seen.size).toBe(icons.length)
    const back = cycleLogo(cycleLogo(l, 'colour', 1, v), 'colour', -1, v)
    expect(back).toEqual(l)
  })

  it('a saved logo that now clashes with a village is moved to an allowed one', () => {
    const v = villageLogos(7, 6)
    const fixed = fixPlayerLogo({ icon: v[0]!.icon, colour: v[0]!.colour }, v)
    expect(playerIcons(v)).toContain(fixed.icon)
    expect(playerColours(v)).toContain(fixed.colour)
  })

  it('the save round-trips by id; junk decodes to undefined', () => {
    const l = { icon: 3, colour: 5 }
    expect(decodePlayerLogo(encodePlayerLogo(l))).toEqual(l)
    for (const t of [null, '', 'x', '[2,"bow","teal"]', '[1,"nope","teal"]']) expect(decodePlayerLogo(t)).toBeUndefined()
  })

  it('there are enough colours and icon groups for the most villages a world can have (TUNING.world.villageCountMax), with some left for the player', () => {
    const groups = new Set(LOGO_ICONS.map((i) => i.group)).size
    expect(LOGO_COLOURS.length).toBeGreaterThan(TUNING.world.villageCountMax)
    expect(groups).toBeGreaterThan(TUNING.world.villageCountMax)
  })

  it('the logo screen: its status lines (not on the shout form)', () => {
    const info: VillageInfo = { name: 'V', slot: 0, slots: 1, people: 3, lost: 0, home: 0, trading: true, aboardHere: 0, logo: { icon: 'star', colour: 'teal', editing: true } }
    expect(statusLines(info).join(' ')).toContain(ICON_NAMES.star)
    expect(statusLines(info).join(' ')).toContain(COLOUR_NAMES.teal)
    expect(statusLines({ ...info, slot: -1, shout: true }).join(' ')).not.toContain(ICON_NAMES.star)
  })

  it('every icon and colour has a name in src/content/logo.ts', () => {
    for (const ic of LOGO_ICONS) expect(ICON_NAMES[ic.id], ic.id).toBeTruthy()
    for (const c of LOGO_COLOURS) expect(COLOUR_NAMES[c.id], c.id).toBeTruthy()
  })

  it('the Harbour master has the logo choice at a dock (not when shouting); the logo screen (a list) has Emblem, Colour, Done', () => {
    const base: VillageInfo = { name: 'V', slot: 0, slots: 1, people: 3, lost: 0, home: 0, trading: true, aboardHere: 0, logo: { icon: 'star', colour: 'teal', editing: false } }
    expect(screenChoices('harbour', base).some((r) => r.id === 'logo' && r.enabled)).toBe(true)
    expect(screenChoices('harbour', { ...base, slot: -1, shout: true }).some((r) => r.id === 'logo')).toBe(false)
    const logo = screenChoices('logo', { ...base, logo: { icon: 'star', colour: 'teal', editing: true } }) // (Q591: a village-list screen under the Harbour master)
    expect(logo.map((r) => r.id)).toEqual(['logoIcon', 'logoColour', 'back'])
    expect(logo[0]!.label).toContain(ICON_NAMES.star); expect(logo[0]!.value?.text).toContain(ICON_NAMES.star); expect(logo[1]!.label).toContain(COLOUR_NAMES.teal)
    expect(screenChoices('logo', { ...base, dinghy: true })).toEqual([{ id: 'back', label: expect.any(String), desc: expect.any(String), enabled: true }]) // (the dinghy has no sail logo: only Back; the game never opens it)
    expect(parentScreen('logo')).toBe('harbour')
  })
})

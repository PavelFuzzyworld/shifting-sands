import { describe, expect, it } from 'vitest'
import { questsFooter } from '../src/input/bindings.ts'
import { TRAVEL_TEXT } from '../src/content/menu.ts'
import { decide } from '../src/input/controlMode.ts'
import { TOUCH_CONTROLS, TOUCH_GESTURES, KEY_CONTROLS, KEY_DEBUG_CONTROLS, KEY_MAP_CONTROLS, PAD_CONTROLS, PAD_DEBUG_CONTROLS, PAD_MAP_CONTROLS, PAD_CINEMATIC_CONTROLS, PAD_DOCK_CONTROLS, PAD_BATTLE_CONTROLS, KEY_BATTLE_CONTROLS, PAD_LOOK_CONTROLS, PAD_GLASS_CONTROLS, KEY_GLASS_CONTROLS, glassFooter, padGlassControls, glassFooterItems, keyControls, padStickClickName, battleFooter, TOUCH_MAP_FOOTER, mapFooter, cinematicFooter, listKeyFooter, dockFooter, padButtonName } from '../src/input/bindings.ts'
import { existsSync } from 'node:fs'
import { GLYPH_IDS, dpadGlyphId, glyphUrls, padGlyphId } from '../src/ui/glyphs.ts'
import { UI_IDS, uiSpriteUrls, uiTexture } from '../src/ui/uiSprites.ts'
import { PAD_LAYOUTS, padFamilyOf } from '../src/input/padLayouts.ts'

describe('controls table', () => {
  it('lists every pad slot once, and every glyph it uses exists', () => {
    const slots = PAD_CONTROLS.map((c) => c.slot)
    expect(new Set(slots).size).toBe(slots.length)
    expect(slots.length).toBe(13)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const)
      for (const c of PAD_CONTROLS) expect(GLYPH_IDS, `${f} ${c.slot}`).toContain(padGlyphId(f, c.slot))
    for (const k of [...KEY_CONTROLS, ...KEY_DEBUG_CONTROLS]) for (const g of k.glyphs) expect(GLYPH_IDS, g).toContain(g)
    const dslots = PAD_DEBUG_CONTROLS.map((c) => c.slot)
    expect(new Set(dslots).size).toBe(dslots.length)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const) for (const c of PAD_DEBUG_CONTROLS) expect(GLYPH_IDS).toContain(padGlyphId(f, c.slot))
  })
  it('pins the play rows: R2 throttle, L2 brake, R1 Quests, R3 reset camera (Q346), L1 debug mode, D-pad right music, Triangle minimap range (2026-11-18), rumble stopped in the pause menu, Cross interact, Square planned (no gears, no boost placeholders)', () => {
    const row = (slot: string) => PAD_CONTROLS.find((c) => c.slot === slot)!
    expect(row('r2').label).toMatch(/throttle/i)
    expect(row('l2').label).toMatch(/brake/i)
    expect(row('r1').label).toMatch(/quests/i)
    expect(row('l1').label).toMatch(/debug mode/i)
    expect(row('dpad').label).toMatch(/music \(right[;)]/i) // (Pavel, 2026-11-18: the music moved from Triangle to D-pad right)
    expect(row('options').label).toMatch(/rumble.*0 % = off/i) // the controls panel says how to stop rumble (there is no Circle / X switch any more)
    expect(row('east').label).toMatch(/pause menu/i)
    expect(row('rstick').label).toMatch(/R3.*spyglass/i) // (Q677: R3 is the spyglass; the pad has no reset camera any more, the key R keeps it)
    expect(row('rstick').label).not.toMatch(/reset camera/i)
    expect(KEY_CONTROLS.some((k) => /spyglass.*\(planned\)/i.test(k.label) || (!k.works && /spyglass/i.test(k.label)))).toBe(false)
    expect(KEY_CONTROLS.some((k) => k.glyphs.includes('key_y') && k.works && /spyglass/i.test(k.label))).toBe(true)
    expect(row('north').label).toMatch(/minimap/i) // (Pavel, 2026-11-18: Triangle = minimap range)
    expect(KEY_CONTROLS.some((k) => k.glyphs.includes('key_q') && /quests/i.test(k.label))).toBe(true)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'openQuests')!.target).toBe('quests')
    expect(row('dpad').label).toMatch(/music \(right[;)]/i) // (Pavel, 2026-11-18: the music moved from Triangle to D-pad right)
    for (const l of [...PAD_CONTROLS, ...PAD_DEBUG_CONTROLS, ...PAD_MAP_CONTROLS, ...PAD_CINEMATIC_CONTROLS, ...PAD_DOCK_CONTROLS, ...PAD_BATTLE_CONTROLS, ...PAD_LOOK_CONTROLS, ...PAD_GLASS_CONTROLS, ...TOUCH_CONTROLS, ...KEY_DEBUG_CONTROLS].flatMap((c) => [c.label, (c as { short?: string }).short ?? ''])) expect(l).not.toMatch(/\bQ\d{3}\b/) // Q743: no work-item numbers anywhere a player reads
    for (const c of [...TOUCH_CONTROLS, ...TOUCH_GESTURES]) expect(c.short.length).toBeLessThanOrEqual(26) // Q744 (Pavel 2026-11-28: "please shorten the callouts the same way"): the touch ? callouts are short too
    for (const k of KEY_CONTROLS) { expect(k.label).not.toMatch(/\bQ\d{3}\b/); expect(k.label.length).toBeLessThanOrEqual(34) } // Q743 (Pavel 2026-11-28: "very crowded and has references to queue work items"): short player words, no work-item numbers (rumble Off lives in the pause menu's Controls tab)
    expect(KEY_CONTROLS.some((k) => k.glyphs.includes('key_z') && /north up/i.test(k.label))).toBe(true)
    expect(KEY_CONTROLS.some((k) => k.glyphs.includes('key_x'))).toBe(false) // X no longer toggles rumble
    expect(PAD_CONTROLS.some((c) => /Rumble off \/ on/i.test(c.label))).toBe(false)
    expect(TOUCH_CONTROLS.some((c) => /Rumble button/i.test(c.gesture))).toBe(false)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'togglePause')!.label).toMatch(/rumble/i)
    expect(row('south').works).toBe(true)
    expect(row('south').label).toMatch(/interact/i)
    expect(row('west').works).toBe(true) // (Q497: Square aims at a pirate; the planned horn / flare is no longer listed, Q743)
    expect(row('west').label).toMatch(/aim at a pirate/i)
    for (const c of PAD_CONTROLS) expect(c.label, c.slot).not.toMatch(/gear|afterburner|ludicrous/i)
    for (const k of KEY_CONTROLS) expect(k.label).not.toMatch(/gear|afterburner|ludicrous/i)
  })
  it('pins the debug rows: Cross freeze time, Triangle ludicrous speed, D-pad scenes, Square / Circle time, Share send to Claude (Q614); and the storm keys on the D-pad up / down (Pavel 2026-11-28: were L2 / L3)', () => {
    const row = (slot: string) => PAD_DEBUG_CONTROLS.find((c) => c.slot === slot)!
    expect(row('south').label).toMatch(/freeze/i)
    expect(row('north').label).toMatch(/ludicrous/i)
    expect(row('dpad').label).toMatch(/scene/i)
    expect(row('west').label).toMatch(/time.*back/i)
    expect(row('east').label).toMatch(/time.*forward/i)
    expect(row('share').label).toMatch(/Claude/)
    for (const t of [/burn/i, /perfect world/i, /next dock/i]) { expect(PAD_DEBUG_CONTROLS.map((c) => c.label).join(), String(t)).not.toMatch(t); expect(KEY_DEBUG_CONTROLS.map((k) => k.label).join(), String(t)).not.toMatch(t) } // (Q751: removed)
    expect(row('dpad').label).not.toMatch(/dust cycle/i) // (Q751: removed)
    expect(row('dpad').label).toMatch(/storm tier.*\(up\).*storm \(down/i)
    expect(row('l1').label).toMatch(/debug/i)
    for (const c of PAD_CONTROLS) expect(c.label).not.toMatch(/\bL3\b/)
    expect(PAD_DEBUG_CONTROLS.find((c) => c.slot === 'lstick' || c.slot === 'l2')).toBeUndefined() // (the storm keys left L3 / L2)
    expect(KEY_DEBUG_CONTROLS.map((k) => k.label).join()).toMatch(/storm/i)
    expect(KEY_DEBUG_CONTROLS.map((k) => k.label).join()).toMatch(/Freeze.*Ludicrous.*scene.*Time of day/i)
  })
  it('every map control has the pictures its footer shows (Q447): pad slots and keyboard glyph ids that exist', () => {
    const slots = new Set(['l1', 'l2', 'r1', 'r2', 'lstick', 'rstick', 'dpad', 'south', 'east', 'west', 'north', 'share', 'options', 'dpad_up', 'dpad_down'])
    for (const c of PAD_MAP_CONTROLS) { expect(c.glyphs.length).toBeGreaterThan(0); for (const g of c.glyphs) expect(slots.has(g), g).toBe(true) }
    for (const c of KEY_MAP_CONTROLS) { expect(c.glyphs.length).toBeGreaterThan(0); for (const g of c.glyphs) expect(GLYPH_IDS.includes(g), g).toBe(true) }
    expect(PAD_MAP_CONTROLS.map((c) => c.glyphs.join()).join(' ')).toMatch(/east.*lstick.*rstick.*dpad_up.*south.*west.*north/)
  })
  it('the map screen lists the cursor and the waypoint on every device (pad, keys, touch)', () => {
    const pad = PAD_MAP_CONTROLS.map((c) => `${c.keys} ${c.label}`).join(' '), key = KEY_MAP_CONTROLS.map((c) => `${c.keys} ${c.label}`).join(' ')
    expect(pad).toMatch(/left stick.*move cursor/i)
    expect(pad).toMatch(/right stick.*pan/i)
    expect(pad).toMatch(/Cross.*waypoint/i)
    expect(pad).toMatch(/Square.*clear waypoint/i)
    expect(key).toMatch(/W A S D.*move cursor/i)
    expect(key).toMatch(/Enter.*waypoint/i)
    expect(key).toMatch(/Delete.*clear waypoint/i)
    expect(TOUCH_MAP_FOOTER).toMatch(/tap.*cursor/i)
    expect(TOUCH_MAP_FOOTER).toMatch(/WP/)
    expect(TOUCH_MAP_FOOTER).toMatch(/Legend/)
    expect(pad).toMatch(/Triangle.*legend/i)
    expect(key).toMatch(/L legend/)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'cycleLegend')?.works).toBe(true)
    for (const pd of [true, false]) { const f = mapFooter(pd).split('\n'); expect(f.length).toBe(2); expect(f.every((l) => l.length < 150)).toBe(true) }
    for (const a of ['placeWaypoint', 'clearWaypoint', 'toggleNorthUp'] as const) expect(TOUCH_CONTROLS.find((c) => c.action === a)?.works, a).toBe(true)
  })
  it('the key list has no planned (dimmed) rows (Q743)', () => {
    expect(KEY_CONTROLS.every((c) => c.works)).toBe(true) // Q743: the desktop list shows only what works (the planned horn row is gone)
  })
  it('has a layout (every control placed inside the picture, L2/R2 just above it) for every family', () => {
    for (const l of Object.values(PAD_LAYOUTS)) {
      for (const c of PAD_CONTROLS) {
        const p = ({ l1: l.l1, r1: l.r1, l2: l.l2, r2: l.r2 } as Record<string, { x: number; y: number }>)[c.slot] ?? (l as unknown as Record<string, { x: number; y: number }>)[c.slot]
        expect(p, c.slot).toBeDefined()
        expect(p!.x).toBeGreaterThan(0)
        if (!['l2', 'r2'].includes(c.slot)) expect(p!.y).toBeGreaterThan(0)
        expect(p!.x).toBeLessThan(l.width)
        expect(p!.y).toBeLessThan(l.height)
      }
      expect(l.l2.y).toBeLessThan(0)
    }
  })
  it('recognises the pad families from Gamepad.id', () => {
    expect(padFamilyOf('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation')
    expect(padFamilyOf('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox')
    expect(padFamilyOf('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo')
    expect(padFamilyOf('something else')).toBe('xbox')
  })
  it('every image the game loads exists under public/assets, including the d-pad arms', () => {
    for (const url of glyphUrls('/')) expect(existsSync(`public${url}`), url).toBe(true)
    for (const url of uiSpriteUrls('/')) expect(existsSync(`public${url}`), url).toBe(true) // the UI toolkit's sprites (Q296), loaded after the glyphs
    expect(uiTexture(UI_IDS[0]!)).toBe(GLYPH_IDS.length)
    expect(uiTexture('kit.panel')).toBe(uiTexture('kit.inset')) // (one image, one texture)
    expect(uiSpriteUrls('/')).toHaveLength(new Set(uiSpriteUrls('/')).size)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const)
      for (const d of ['up', 'down', 'left', 'right'] as const) expect(GLYPH_IDS).toContain(dpadGlyphId(f, d))
  })
})

describe('touch controls table', () => {
  it('has a touch route for every Actions field, once each, planned ones marked', () => {
    const actions = Object.keys(decide({ mapOpen: false, held: new Set(), pressed: new Set(), throttle: 0, brake: 0 }))
    const rows = TOUCH_CONTROLS.map((c) => c.action as string).filter((a) => a !== 'tilt' && a !== 'fullscreen')
    expect(new Set(rows).size).toBe(rows.length)
    for (const a of actions) expect(rows, a).toContain(a)
    for (const r of rows) expect(actions, r).toContain(r)
    for (const c of TOUCH_CONTROLS) if (!c.works) expect(c.gesture, c.action).toMatch(/planned: stage 3/) // stage 2 is built: only the debug rows are still planned
    expect(TOUCH_CONTROLS.map((c) => c.action)).toEqual(expect.arrayContaining(['tilt', 'fullscreen']))
  })
})

describe('auto-dock rows (Q302)', () => {
  it('the cinematic and dock lists keep every pad slot once and name Skip, the village menu and Undock; the key footers say the same', () => {
    for (const list of [PAD_CINEMATIC_CONTROLS, PAD_DOCK_CONTROLS]) expect(list.map((c) => c.slot)).toEqual(PAD_CONTROLS.map((c) => c.slot))
    const row = (list: typeof PAD_CONTROLS, slot: string) => list.find((c) => c.slot === slot)!
    expect(row(PAD_CINEMATIC_CONTROLS, 'east').label).toMatch(/skip/i)
    expect(row(PAD_CINEMATIC_CONTROLS, 'east').label).toMatch(/alongside/i) // (Q312: the train lock-on has the same cinematics)
    expect(row(PAD_CINEMATIC_CONTROLS, 'south').label).toMatch(/off/i)
    expect(row(PAD_DOCK_CONTROLS, 'dpad').label).toMatch(/village list and train menu: select/i)
    expect(row(PAD_DOCK_CONTROLS, 'dpad').label).toMatch(/train menu/i)
    expect(row(PAD_DOCK_CONTROLS, 'south').label).toMatch(/village list and train menu: hold to choose/i)
    expect(row(PAD_DOCK_CONTROLS, 'east').label).toMatch(/set sail/i)
    expect(row(PAD_DOCK_CONTROLS, 'east').label).toMatch(/undock/i)
    expect(row(PAD_CONTROLS, 'south').label).toMatch(/hold.*dock/i)
    expect(KEY_CONTROLS.some((k) => k.glyphs.includes('key_e') && /hold/i.test(k.label))).toBe(true)
    expect(cinematicFooter()).toMatch(/Backspace: skip/)
    expect(dockFooter()).toMatch(/Undock/)
    const held = listKeyFooter({ choose: 'hold', circle: 'none' }) // (Q591: the village list's and the train menu's: no Backspace / Esc back since Pavel 2026-11-22, the held Back row goes up a level)
    expect(held).toMatch(/Up \/ Down \(W \/ S\): select/); expect(held).toMatch(/Hold Enter \/ Space: choose/); expect(held).not.toMatch(/Backspace|Esc/); expect(held).toMatch(/hold a row/)
    expect(held).not.toMatch(/Left \/ Right/); expect(listKeyFooter({ choose: 'hold', circle: 'none', values: true })).toMatch(/Up \/ Down \(W \/ S\): select   Left \/ Right \(A \/ D\): change/) // (Q591 slice 3: the sail logo screen's value rows)
    const press = listKeyFooter({ choose: 'press', circle: 'back' })
    expect(press).toMatch(/(^|   )Enter \/ Space: choose/); expect(press).toMatch(/Backspace \/ Esc: back/); expect(press).toMatch(/Mouse: click/)
    expect(dockFooter()).not.toMatch(/tab/i) // the village / train menu has no tabs (Q362 is the pause menu's)
  })
  it('every new action has a touch row', () => {
    for (const a of ['dockHold', 'skipCinematic', 'dockMenu']) expect(TOUCH_CONTROLS.some((c) => c.action === a && c.works), a).toBe(true)
  })
})

describe('Targeting panel rows (Q497, replaces the Standoff rows)', () => {
  it('the battle list keeps every pad slot once: stick = labels, D-pad = actions, the D-pad steps the strip (left / right the ammunition), Cross HELD does every row, Back to the helm (a row) is the only way out; the key footer and the touch route say the same', () => {
    expect(PAD_BATTLE_CONTROLS.map((c) => c.slot)).toEqual(PAD_CONTROLS.map((c) => c.slot))
    const row = (slot: string) => PAD_BATTLE_CONTROLS.find((c) => c.slot === slot)!
    expect(row('dpad').label).toMatch(/choose the action/i)
    expect(row('lstick').label).toMatch(/target labels/i)
    expect(row('l1').label).toMatch(/not used/i); expect(row('r1').label).toMatch(/not used/i)
    expect(row('south').label).toMatch(/hold.*do the chosen row/i); expect(row('south').label).toMatch(/Back to the helm/)
    expect(row('north').label).toMatch(/not used/i); expect(row('dpad').label).toMatch(/Defen[cs]e.*Interact/i)
    expect(row('dpad').label).toMatch(/Back to the helm/); expect(row('east').label).not.toMatch(/close/i); expect(row('west').label).toMatch(/not used/i); expect(row('west').label).toMatch(/Back to the helm/)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const) for (const c of PAD_BATTLE_CONTROLS) expect(GLYPH_IDS).toContain(padGlyphId(f, c.slot))
    expect(battleFooter()).not.toMatch(/end turn/i); expect(battleFooter()).toMatch(/W A S D: target label.*Up \/ Down: action.*Left \/ Right: change the choice/); expect(battleFooter()).not.toMatch(/Q \/ E/); expect(battleFooter()).toMatch(/Hold Enter \/ Space: do it/); expect(battleFooter()).not.toMatch(/\bR: /); expect(battleFooter()).not.toMatch(/Backspace|: close/)
    expect(KEY_BATTLE_CONTROLS.every((k) => k.keys && k.label)).toBe(true)
    const touch = TOUCH_CONTROLS.find((c) => c.action === 'battle')!
    expect(touch.works).toBe(true); expect(touch.label).toMatch(/press and HOLD a row/); expect(touch.label).toMatch(/Back to the helm/); expect(touch.label).not.toMatch(/X closes/); expect(touch.label).toMatch(/SKIP/); expect(touch.label).toMatch(/44/)
    const aim = TOUCH_CONTROLS.find((c) => c.action === 'openAim')!
    expect(aim.works).toBe(true); expect(aim.gesture).toMatch(/AIM button/); expect(aim.target).toBe('aim')
  })
  it('Square / F open the panel in play: the pad row and the key row work and say so', () => {
    expect(PAD_CONTROLS.find((c) => c.slot === 'west')!.label).toMatch(/aim at a pirate/i)
    expect(KEY_CONTROLS.some((c) => c.works && c.glyphs.includes('key_f') && /aim at a pirate/i.test(c.label))).toBe(true)
    expect(GLYPH_IDS).toContain('key_f')
  })
})

describe('button names in the controls panel (Pavel, 2026-11-16: name the button in each label)', () => {
  it('every slot has a name in every pad family, and the face buttons follow each family', () => {
    const slots = ['l1', 'l2', 'r1', 'r2', 'lstick', 'rstick', 'dpad', 'south', 'east', 'west', 'north', 'share', 'options'] as const
    for (const f of ['playstation', 'xbox', 'nintendo'] as const) for (const sl of slots) expect(padButtonName(sl, f).length, `${f} ${sl}`).toBeGreaterThan(0)
    expect(['south', 'east', 'west', 'north'].map((s) => padButtonName(s as 'south', 'playstation'))).toEqual(['Cross', 'Circle', 'Square', 'Triangle'])
    expect(['south', 'east', 'west', 'north'].map((s) => padButtonName(s as 'south', 'xbox'))).toEqual(['A', 'B', 'X', 'Y'])
    expect(['south', 'east', 'west', 'north'].map((s) => padButtonName(s as 'south', 'nintendo'))).toEqual(['B', 'A', 'Y', 'X'])
  })
})

describe('Q630: look-around rows', () => {
  it('the look list keeps every pad slot once and names the way back, the views, the turn and the menus; the keys list says the same', () => {
    expect(PAD_LOOK_CONTROLS.map((c) => c.slot)).toEqual(PAD_CONTROLS.map((c) => c.slot))
    const row = (slot: string) => PAD_LOOK_CONTROLS.find((c) => c.slot === slot)!
    expect(row('east').label).toMatch(/hold.*back/i); expect(row('dpad').label).toMatch(/view/i); expect(row('rstick').label).toMatch(/turn/i)
    expect(row('options').label).toMatch(/resumes/i); expect(row('south').label).toMatch(/not used/i); expect(row('south').label).toMatch(/leave the train/i)
    expect(PAD_CONTROLS.find((c) => c.slot === 'east')!.label).toMatch(/look around/i) // (the regular list says how to go in)
    expect(KEY_CONTROLS.some((c) => /look around/i.test(c.label) && c.works && c.glyphs.includes('key_backspace'))).toBe(true)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'look')).toMatchObject({ works: true })
    expect(TOUCH_CONTROLS.find((c) => c.action === 'look')!.gesture).toMatch(/VIEW/)
  })
})

describe('Q677 the spyglass rows', () => {
  it('the glass list keeps every pad slot once (stick aims, D-pad zooms, Circle closes), every glyph exists, the key footer and the touch rows say the same', () => {
    expect(PAD_GLASS_CONTROLS.map((c) => c.slot)).toEqual(PAD_CONTROLS.map((c) => c.slot))
    const row = (slot: string) => PAD_GLASS_CONTROLS.find((c) => c.slot === slot)!
    expect(row('rstick').label).toMatch(/aim/i); expect(row('rstick').label).toMatch(/R3 closes/i)
    expect(row('dpad').label).toMatch(/zoom/i); expect(row('east').label).toMatch(/close/i)
    for (const slot of ['lstick', 'r2', 'l2']) expect(row(slot).label).toMatch(/off \(time stands still\)/i)
    for (const f of ['playstation', 'xbox', 'nintendo'] as const) for (const c of PAD_GLASS_CONTROLS) expect(GLYPH_IDS).toContain(padGlyphId(f, c.slot))
    expect(GLYPH_IDS).toContain('key_y')
    expect(KEY_GLASS_CONTROLS.every((k) => k.keys && k.label)).toBe(true)
    expect(glassFooter()).toMatch(/aim.*zoom.*close.*pause/)
    expect(glassFooter()).not.toMatch(/photo/i); expect(glassFooter(true)).toMatch(/F: photo/) // (Q678: the photo hint only with a camera)
    expect(row('west').label).toMatch(/not used/i) // (no camera: no Square row)
    expect(PAD_CONTROLS.find((c) => c.slot === 'rstick')!.label).toMatch(/R3.*spyglass/i)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'openGlass')!.target).toBe('glass')
    expect(TOUCH_CONTROLS.find((c) => c.action === 'glass')!.label).toMatch(/pinch/i)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'resetCamera')!.gesture).toMatch(/key R/)
  })
})

describe('Q678 the photo shows only with a camera', () => {
  it('the pad rows: Square is a photo row only with a camera, else Spyglass: not used; the glyph footer likewise', () => {
    const west = (cam: boolean) => padGlassControls(cam).find((c) => c.slot === 'west')!.label
    expect(west(false)).toBe('Spyglass: not used'); expect(west(true)).toMatch(/photo/i)
    expect(padGlassControls(true).map((c) => c.slot)).toEqual(PAD_CONTROLS.map((c) => c.slot))
    expect(glassFooterItems(false).map((i) => i[0])).toEqual(['rstick', 'dpad', 'east'])
    expect(glassFooterItems(true).map((i) => i[0])).toEqual(['rstick', 'dpad', 'west', 'east'])
    expect(PAD_CONTROLS.find((c) => c.slot === 'west')!.label).not.toMatch(/photo/i)
  })
  it('the key rows: F and the spyglass row name the photo only with a camera', () => {
    const text = (cam: boolean) => keyControls(cam).filter((k) => k.glyphs.includes('key_y') || k.glyphs.includes('key_f')).map((k) => k.label).join(' | ')
    expect(text(false)).not.toMatch(/photo/i); expect(text(true)).toMatch(/F there: photo/)
    expect(glassFooter(false)).not.toMatch(/photo/i); expect(glassFooter(true)).toMatch(/F: photo/)
  })
  it('the spyglass button reads by pad family', () => {
    expect(padStickClickName('playstation')).toBe('R3'); expect(padStickClickName('xbox')).toBe('RS'); expect(padStickClickName('nintendo')).toBe('R stick')
  })
  it('Q694: the Logbook key footer is short: Enter: choose, or the hold it names', () => {
    expect(questsFooter()).toContain('Enter: choose'); expect(questsFooter(false, 'toss')).toContain('Enter: hold: toss')
    expect(questsFooter(true)).toContain(TRAVEL_TEXT.hold); expect(questsFooter(true)).toContain(`X: ${TRAVEL_TEXT.mark}`); expect(questsFooter()).not.toContain('X:'); expect(questsFooter().length).toBeLessThan(110); expect(questsFooter(true).length).toBeLessThan(110) // (Q716)
    expect(questsFooter(false, undefined, true)).toBe('Arrows: select   Tab: tab   Enter: choose   Q / Esc: close / back') // (Pavel 2026-11-25: an opened photo / entry with two buttons side by side)
    expect(questsFooter()).toContain('Left / Right / Tab: tab')
  })
})

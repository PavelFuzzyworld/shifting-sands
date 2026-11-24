// Q660 slice S1b: the photo panel's pure logic (src/sim/photoUi.ts): who can be photographed, the labels' places, moving between them, the rows.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { nearestInDir } from '../src/sim/aimGrid.ts'
import { rowsProblems } from '../src/sim/holdList.ts'
import type { Rect } from '../src/sim/uiKit.ts'
import { PHOTO_FLASH, type PhotoRoom, flashAlpha, labelAt, photoLabels, photoLayout, photoRows, photoSide, photoSpec, refusalOf, stepLabel, subjectsInSight, type PhotoSubject } from '../src/sim/photoUi.ts'
import { decide, type Frame } from '../src/input/controlMode.ts'
import { KEY_PHOTO_CONTROLS, PAD_CONTROLS, TOUCH_CONTROLS, photoFooter } from '../src/input/bindings.ts'
import { getIslands } from '../src/sim/islands.ts'
import { getLighthouses, lampHidden, lampPos, sightHidden } from '../src/sim/lighthouses.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { buildHash, type Collider } from '../src/sim/collision.ts'
import { TUNING } from '../src/sim/tuning.ts'

const stage = { x: 10, y: 10, w: 620, h: 340 }
const sub = (key: string, x: number, y: number, dist = 60, o: Partial<PhotoSubject> = {}): PhotoSubject => ({ key: key as never, name: key, x: 0, y: 0, z: 0, dist, scr: { x, y }, blocked: false, ...o })
const rectsOverlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('who can be photographed', () => {
  it('range, stage and the line of sight decide; the reasons are named', () => {
    const R = TUNING.photo.range
    expect(R).toBe(150)
    expect(refusalOf(sub('lh:0', 200, 100, R), R, stage)).toBeUndefined()
    expect(refusalOf(sub('lh:0', 200, 100, R + 1), R, stage)).toBe('tooFar')
    expect(refusalOf(sub('lh:0', 700, 100), R, stage)).toBe('offStage')
    expect(refusalOf(sub('lh:0', 200, 100, 60, { scr: undefined }), R, stage)).toBe('offStage') // (behind the camera)
    expect(refusalOf(sub('lh:0', 200, 100), R, stage, [{ x: 150, y: 50, w: 100, h: 100 }])).toBe('offStage') // (behind the panel)
    expect(refusalOf(sub('lh:0', 200, 100, 60, { blocked: true }), R, stage)).toBe('hidden')
  })
  it('subjectsInSight lists the near, visible ones nearest first', () => {
    const all = [sub('v:1', 300, 100, 90), sub('lh:2', 100, 100, 40), sub('train:0', 900, 100, 10), sub('ship:3', 200, 200, 400)]
    expect(subjectsInSight(all, 150, stage).map((s) => s.key)).toEqual(['lh:2', 'v:1'])
    expect(subjectsInSight([], 150, stage)).toEqual([])
  })
  it('sightHidden (shared with the lamp check): a mesa body hides a subject behind it, the ground right at the subject does not, lampHidden is the same line', () => {
    const mesa = getIslands(1).find((i) => i.kind === 'mesa')!, r = mesa.radius, y = mesa.height + 3
    const far = { x: mesa.x + 3 * r, y: heightAt(1, mesa.x + 3 * r, mesa.z) + 6, z: mesa.z }
    expect(sightHidden(1, mesa.x - 3 * r, y, mesa.z, far)).toBe(true) // (through the middle of the mesa)
    expect(sightHidden(1, mesa.x - 3 * r, y + 400, mesa.z, far)).toBe(false) // (a camera high above)
    for (const l of getLighthouses(1).slice(0, 3)) expect(lampHidden(1, l.x + 80, l.baseY + 5, l.z + 40, l)).toBe(sightHidden(1, l.x + 80, l.baseY + 5, l.z + 40, lampPos(l), undefined, l.source === 'mesa' ? l.ref : -1))
  })
  it('colliders hide a subject too (a village wall, a big rock): a tall collider between the deck and a train is in the way, a short one is not', () => {
    let top = -1e9; for (let x = -200; x <= 0; x += 4) top = Math.max(top, heightAt(1, x, 0))
    const y = top + 8, to = { x: 0, y, z: 0 } // (a flat line above every dune: only a collider can be in the way)
    const wall = (t: number): Collider => ({ x: -100, z: 0, r: 8, kind: 'rock', top: t } as unknown as Collider)
    expect(sightHidden(1, -200, y, 0, to)).toBe(false)
    expect(sightHidden(1, -200, y, 0, to, buildHash([wall(y + 60)]))).toBe(true)
    expect(sightHidden(1, -200, y, 0, to, buildHash([wall(y - 5)]))).toBe(false)
  })
})

describe('the labels', () => {
  const chip = { w: 120, h: 28 }, avoid = [{ x: 400, y: 10, w: 230, h: 340 }]
  it('every label with a screen point gets a place inside the stage; none overlap each other or the panel', () => {
    const subs = [sub('v:0', 100, 100), sub('v:1', 130, 110), sub('lh:0', 160, 100), sub('lh:1', 100, 130), sub('train:0', 300, 300), sub('ship:1', 20, 20), sub('herd:1', 10, 10, 60, { scr: undefined })]
    const ls = photoLabels(subs, stage, chip, 8, 1, 0, avoid)
    expect(ls.map((l) => l.key)).toEqual(['v:0', 'v:1', 'lh:0', 'lh:1', 'train:0', 'ship:1']) // (the one behind the camera has none)
    for (const l of ls) { expect(l.rect.x).toBeGreaterThanOrEqual(stage.x - 1e-6); expect(l.rect.y).toBeGreaterThanOrEqual(stage.y - 1e-6); expect(l.rect.x + l.rect.w).toBeLessThanOrEqual(stage.x + stage.w + 1e-6); expect(l.rect.y + l.rect.h).toBeLessThanOrEqual(stage.y + stage.h + 1e-6) }
    for (let i = 0; i < ls.length; i++) { for (let j = i + 1; j < ls.length; j++) expect(rectsOverlap(ls[i]!.rect, ls[j]!.rect), `${ls[i]!.key} / ${ls[j]!.key}`).toBe(false); expect(rectsOverlap(ls[i]!.rect, avoid[0]!), ls[i]!.key).toBe(false) }
  })
  it('the touch target is at least the minimum; the reason is kept; a tap lands on the label', () => {
    const ls = photoLabels([{ ...sub('lh:0', 200, 150), why: 'hidden' }], stage, { w: 60, h: 20 }, 4, 1, 44)
    expect(ls[0]!.hit.w).toBeGreaterThanOrEqual(44); expect(ls[0]!.hit.h).toBeGreaterThanOrEqual(44); expect(ls[0]!.why).toBe('hidden')
    const c = { x: ls[0]!.rect.x + 5, y: ls[0]!.rect.y + 5 }
    expect(labelAt(ls, c.x, c.y)).toBe('lh:0'); expect(labelAt(ls, 0, 0)).toBeUndefined()
  })
  it('the pad moves to the nearest label in the direction pressed, stays at the edge, and starts on the first', () => {
    const ls = photoLabels([sub('a:0', 60, 100), sub('b:0', 260, 100), sub('c:0', 460, 100)].map((s) => ({ ...s, key: s.key as never })), { x: 0, y: 0, w: 1000, h: 400 }, { w: 40, h: 20 }, 4)
    expect(stepLabel(ls, 'a:0' as never, 'right')).toBe('b:0'); expect(stepLabel(ls, 'b:0' as never, 'right')).toBe('c:0'); expect(stepLabel(ls, 'c:0' as never, 'right')).toBe('c:0')
    expect(stepLabel(ls, 'b:0' as never, 'left')).toBe('a:0'); expect(stepLabel(ls, undefined, 'left')).toBe('a:0'); expect(stepLabel([], undefined, 'left')).toBeUndefined()
    const item = (x: number) => ({ rect: { x, y: 0, w: 10, h: 10 } })
    const items = [item(0), item(100), item(300)]
    expect(nearestInDir(items, items[0]!, 'right')).toBe(items[1]); expect(nearestInDir(items, items[0]!, 'left')).toBe(items[0])
  })
})

describe('the rows and the controls', () => {
  it('two held rows; the description says what the label does not: the job and its pay, or that nobody asked, or why not', () => {
    const none = photoRows(undefined)
    expect(none.map((r) => r.id)).toEqual(['take', 'leave']); expect(none[0]!.enabled).toBe(false); expect(none[1]!.enabled).toBe(true)
    const job = photoRows({ wantedBy: 'Marcy', pay: 15 })
    expect(job[0]!.enabled).toBe(true); expect(job[0]!.desc).toContain('Wanted by Marcy'); expect(job[0]!.desc).toContain('15')
    expect(photoRows({ kept: false })[0]!.desc).toMatch(/cannot keep photos/); expect(photoRows({ kept: false })[0]!.desc).not.toMatch(/Photos tab/); expect(photoRows({})[0]!.desc).toMatch(/Photos tab/); expect(photoRows({ kept: true })[0]!.desc).toMatch(/Photos tab/)
    const plain = photoRows({})
    expect(plain[0]!.enabled).toBe(true); expect(plain[0]!.desc).not.toContain('Wanted'); expect(plain[0]!.desc).not.toMatch(/ · \d+ m/) // (no repeat of the label's name and distance)
    const no = photoRows({ why: 'hidden' })
    expect(no[0]!.enabled).toBe(false); expect(no[0]!.note).toBeTruthy(); expect(no[0]!.desc).toBe(no[0]!.note)
    expect(rowsProblems(job, 2)).toEqual([]); expect(photoSpec(job)).toMatchObject({ choose: 'hold', circle: 'none', limit: 2 })
    expect(flashAlpha(0)).toBe(1); expect(flashAlpha(PHOTO_FLASH)).toBe(0); expect(flashAlpha(PHOTO_FLASH / 2)).toBeCloseTo(0.5)
  })
  it("the 'photo' panel takes the targeting panel's controls (stick = labels, D-pad = rows, Cross held chooses, Circle nothing)", () => {
    const f = (battle: 'aim' | 'photo', pressed: string[], held: string[] = []): Frame => ({ mapOpen: false, battle, held: new Set(held) as never, pressed: new Set(pressed) as never, throttle: 0, brake: 0 })
    const a = decide(f('photo', ['aimLeft', 'actDown'], ['doHold'])), b = decide(f('aim', ['aimLeft', 'actDown'], ['doHold']))
    expect(a.mode).toBe('battle'); expect(a.battle).toEqual(b.battle); expect(a.battle).toMatchObject({ target: 'left', act: 'down', hold: true, skip: false })
    expect(decide(f('photo', ['circle'])).battle.skip).toBe(false)
  })
  it('the controls: the keys line names the panel, the pad / key rows mention photographing, the touch row covers the photo panel', () => {
    expect(KEY_PHOTO_CONTROLS.length).toBeGreaterThan(3); expect(photoFooter()).toMatch(/Hold Enter \/ Space: do it/)
    expect(PAD_CONTROLS.find((c) => c.slot === 'west')!.label).toMatch(/photograph/)
    expect(TOUCH_CONTROLS.find((c) => c.action === 'battle')!.gesture).toMatch(/photo panel/)
  })
})

describe('the panel fits (Q660 review)', () => {
  const touchRoom = (W: number, H: number, k: number): { safe: Rect; keep: Rect[] } => ({ safe: { x: 47, y: 0, w: W - 47 - 21, h: H }, keep: [{ x: W - 21 - 60 * k, y: 8 * k, w: 52 * k, h: 52 * k }] })
  const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  const within = (r: { x: number; y: number; w: number; h: number }, o: typeof r): boolean => r.x >= o.x - 1e-6 && r.y >= o.y - 1e-6 && r.x + r.w <= o.x + o.w + 1e-6 && r.y + r.h <= o.y + o.h + 1e-6
  for (const [W, H, k, touch] of [[667, 375, 0.9, true], [800, 330, 0.8, true], [1280, 720, 1, false], [1000, 600, 0.8, false]] as const) for (const side of ['left', 'right'] as const) {
    it(`${W}x${H}${touch ? ' touch' : ''}, parchment ${side}: inside the screen and the insets, clear of the Pause button, the view and stage beside it`, () => {
      const room: PhotoRoom = touch ? touchRoom(W, H, k) : {}, L = photoLayout(W, H, k, touch, side, room), S = room.safe ?? { x: 0, y: 0, w: W, h: H }
      for (const r of [L.parch, L.title, ...L.rows, L.desc]) expect(within(r, S), JSON.stringify(r)).toBe(true)
      for (const r of [...L.rows, L.desc, L.title]) expect(within(r, L.parch), JSON.stringify(r)).toBe(true) // (everything on the paper)
      expect(overlap(L.rows[0]!, L.rows[1]!)).toBe(false); expect(overlap(L.rows[1]!, L.desc)).toBe(false)
      for (const q of room.keep ?? []) { expect(overlap(L.parch, q), 'Pause').toBe(false); expect(overlap(L.stage, q), 'stage / Pause').toBe(false) }
      expect(overlap(L.view, L.parch)).toBe(false); expect(overlap(L.stage, L.parch)).toBe(false); expect(within(L.stage, L.view) || L.stage.y >= L.view.y).toBe(true)
      expect(L.stage.w).toBeGreaterThan(touch ? 150 : 400); expect(L.stage.h).toBeGreaterThan(touch ? 100 : 300)
      expect(L.chip.w).toBeLessThanOrEqual(L.stage.w); expect(L.chip.h).toBeLessThan(L.stage.h)
      if (!touch) expect(L.footer.cy + 8).toBeLessThanOrEqual(L.parch.y + L.parch.h)
    })
  }
  it('labels stand inside the stage, below the Pause button, even for a subject at the very top edge', () => {
    const room = touchRoom(667, 375, 0.9), L = photoLayout(667, 375, 0.9, true, 'left', room)
    const ls = photoLabels([sub('lh:0', L.stage.x + 60, 12)], L.stage, L.chip, 8, 0.9, 44, room.keep)
    expect(within(ls[0]!.rect, L.stage)).toBe(true); expect(ls[0]!.rect.y).toBeGreaterThanOrEqual(room.keep[0]!.y + room.keep[0]!.h)
  })
  it('photoSide puts the parchment where it hides fewer subjects, with the room kept', () => {
    const room = touchRoom(667, 375, 0.9), left = photoLayout(667, 375, 0.9, true, 'left', room).parch, right = photoLayout(667, 375, 0.9, true, 'right', room).parch
    expect(photoSide([sub('a:1', left.x + 20, left.y + 20)], 667, 375, 0.9, true, room)).toBe('right')
    expect(photoSide([sub('a:1', right.x + 20, right.y + 80)], 667, 375, 0.9, true, room)).toBe('left')
    expect(photoSide([], 1280, 720, 1, false)).toBe('left')
  })
})

describe('the wiring in main.ts', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('Square: a pirate in reach wins, else the photo panel; the panel stops the ship and freezes the world', () => {
    expect(src).toMatch(/if \(aimNow\) openAim\(aimNow\); else if \(photoAvailable\(\)\) openPhoto\(\)/)
    expect(src).toMatch(/!fight\?\.show && !photo && !freeze\.scene\) \{ const mine/)
    expect(src).toMatch(/function openPhoto\(\)[^]*?freeze\.battle = true/); expect(src).toMatch(/function closePhoto\(\)[^]*?freeze\.battle = false/)
  })
  it('the panel and the readiness check open only where canMeet has it, minus the pirate parts, never riding a train', () => {
    const gate = src.slice(src.indexOf('function photoGate()'), src.indexOf('function photoGate()') + 700)
    for (const w of ['blackout', 'outScene', 'titleUp', 'pause.paused', 'pause.map', 'questsOpen', 'shipKin()', 'vig', 'tour', 'dockBuild', 'boarding', 'landing', 'anyCine()', 'anyMenu()', 'trainRiding(trainDock)']) expect(gate, w).toContain(w)
    expect(gate).not.toMatch(/piratesOn|vesselCls/)
    expect(src).toMatch(/function photoAvailable\(\): boolean \{\s*if \(!photoGate\(\)/); expect(src).toMatch(/const idle = !photo && !glass\.on && photoGate\(\)/)
  })
  it('the flash is not drawn over the pause menu or the map, and pausing ends it', () => {
    expect(src).toMatch(/if \(photoFlash >= 0 && !pause\.paused && !pause\.map\) drawFlash/); expect(src).toMatch(/listsOff\(\); photoFlash = -1;/)
  })
  it('choosing a photo job in the Logbook has its own toast; the quest rows are built once; the subjects are seen through the shared line of sight', () => {
    expect(src).toMatch(/r\.kind === 'photo' \? characterText\('toastSet', \{ what: r\.what \}\)/)
    expect((src.match(/characterQuestRows\(\)/g) ?? []).length).toBe(2) // (the definition and the one call)
    expect(src).toMatch(/sightHidden\(SEED, eye\.x, eye\.y, eye\.z, c, colliders/)
    expect(src).toMatch(/ensureJob\(SEED, st, photoKnownJobs\(\), trainsState \? \[\] : \['train'\]\)/)
  })
  it('the shutter calls the S1c hook before the flash, pays through earn (kind photo) and saves the characters', () => {
    expect(src).toMatch(/function takePhoto\(key: SubjectKey\): void \{\s*onPhotoTaken\(key\)\s*photoFlash = 0/)
    expect(src).toMatch(/earnCoins\('photo', photoPay\(\)\)/); expect(src).toMatch(/saveCharacters\(world\.seed, charStates\)/)
    expect(src).toMatch(/extra: photoRows0/)
  })
})

describe('Q671: the photo panel with a real pad / keys', () => {
  const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
  it('the D-pad does not zoom the camera while the panel is open (it steps the rows)', () => {
    expect(src).toMatch(/const dpadZoom = act\.mode !== 'debug' && !photo\b/)
  })
  it("the dock branch's per-tick list reset leaves the photo panel's list and pointer alone (else its hold never fills)", () => {
    expect(src).toMatch(/\} else if \(photo\) \{ holdOff\(visitList\); holdOff\(trainList\) \} else listsOff\(\)/)
  })
})

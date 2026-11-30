// Q660 S1b / Q678: the pure parts of photography: what a shot is (decidePhoto), the flash, and the line of sight the spyglass and the photo subjects share; the wiring in main.ts (source pins).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PHOTO_FLASH, decidePhoto, decideShutter, flashAlpha, photoNames, shutterReady, subjectKeyOf } from '../src/sim/photoUi.ts'
import { PHOTO_SHORT, photoText } from '../src/content/photos.ts'
import { characterText } from '../src/content/characters.ts'
import { decide, type Frame } from '../src/input/controlMode.ts'
import { retakeFooter } from '../src/input/bindings.ts'
import { getIslands } from '../src/sim/islands.ts'
import { getLighthouses, lampHidden, lampPos, sightHidden } from '../src/sim/lighthouses.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { buildHash, type Collider } from '../src/sim/collision.ts'
import { TUNING } from '../src/sim/tuning.ts'

describe('what a shot is (Q678: photos are taken in the spyglass)', () => {
  const R = TUNING.photo.range
  it('the centred subject within the range is a SUBJECT photo; nothing or a far subject is a FREE photo', () => {
    expect(R).toBe(150)
    expect(decidePhoto({ key: 'lh:0', dist: 100 }, R)).toEqual({ kind: 'subject', key: 'lh:0' })
    expect(decidePhoto({ key: 'v:2', dist: R }, R)).toEqual({ kind: 'subject', key: 'v:2' })
    expect(decidePhoto({ key: 'lh:0', dist: R + 1 }, R)).toEqual({ kind: 'free' })
    expect(decidePhoto(undefined, R)).toEqual({ kind: 'free' })
  })
  it('Q342: a pirate ship within the range is the ONE subject `pirate` (any id), beyond the range a free photo; the other new subjects are their own keys', () => {
    expect(decidePhoto({ key: 'pirate:small:3', dist: 20 }, R)).toEqual({ kind: 'subject', key: 'pirate:small' })
    expect(decidePhoto({ key: 'pirate:medium:7', dist: R }, R)).toEqual({ kind: 'subject', key: 'pirate:medium' })
    expect(decidePhoto({ key: 'pirate:large:3', dist: R + 1 }, R)).toEqual({ kind: 'free' })
    expect(subjectKeyOf('pirate:large:12')).toBe('pirate:large'); expect(subjectKeyOf('pirate:small:4')).not.toBe(subjectKeyOf('pirate:medium:4')); expect(subjectKeyOf('lh:2')).toBe('lh:2'); expect(subjectKeyOf('ghost')).toBe('ghost'); expect(subjectKeyOf('bigcat:1')).toBe('bigcat:1')
    expect(decidePhoto({ key: 'ghost', dist: 50 }, R)).toEqual({ kind: 'subject', key: 'ghost' })
  })
  it('Chubs and the house cats are subjects like any other, within the range (Q660 S2: no range perk any more)', () => {
    expect(decidePhoto({ key: 'chubs', dist: 40 }, R)).toEqual({ kind: 'subject', key: 'chubs' })
    expect(decidePhoto({ key: 'pet:1', dist: R }, R)).toEqual({ kind: 'subject', key: 'pet:1' })
    expect(decidePhoto({ key: 'chubs', dist: R + 1 }, R)).toEqual({ kind: 'free' })
  })
  it('the flash fades out', () => {
    expect(flashAlpha(0)).toBe(1); expect(flashAlpha(PHOTO_FLASH)).toBe(0); expect(flashAlpha(PHOTO_FLASH / 2)).toBeCloseTo(0.5)
  })
})

describe('Q678 the shutter and the free photo\'s names', () => {
  it('Square does nothing without a camera, with the glass shut, or while the flash is still up', () => {
    expect(shutterReady(true, true, false)).toBe(true)
    expect(shutterReady(false, true, false)).toBe(false); expect(shutterReady(true, false, false)).toBe(false); expect(shutterReady(true, true, true)).toBe(false)
  })
  it('names: a centred thing with its nearest village, a village by itself, a pirate\'s short label, a view near the village, a view in a world with none', () => {
    expect(photoNames({ key: 'ship:3', name: 'a trade ship' }, 'Saltwick')).toEqual({ name: photoText('near', { what: 'A trade ship', village: 'Saltwick' }), short: photoText('shortNear', { what: PHOTO_SHORT.ship, village: 'Saltwick' }) })
    expect(photoNames({ key: 'pirate:small:1', name: 'a small pirate ship' }, 'Saltwick')).toEqual({ name: photoText('near', { what: 'A small pirate ship', village: 'Saltwick' }), short: photoText('shortNear', { what: PHOTO_SHORT['pirate:small'], village: 'Saltwick' }) })
    expect(photoNames({ key: 'v:2', name: 'Saltwick' }, 'Sunken Keel')).toEqual({ name: 'Saltwick' })
    expect(photoNames({ key: 'lh:0', name: 'a lighthouse' }, '')).toEqual({ name: 'A lighthouse' }) // (no village: the name as it came, capitalised)
    const statue = photoNames({ key: 'edith', name: characterText('subjStatue') }, 'Saltwick') // (Q715: before Harold names her)
    expect(statue.name.toLowerCase()).toContain(characterText('subjStatue').toLowerCase()); expect(statue.name).toContain('Saltwick'); expect(statue.short).toContain('Saltwick')
    expect(photoNames({ key: 'edith', name: characterText('subjEdith') }, 'Saltwick')).toEqual({ name: characterText('subjEdith') }) // (after: her own name)
    expect(photoNames(undefined, 'Sunken Keel')).toEqual({ name: photoText('view', { village: 'Sunken Keel' }), short: photoText('shortView', { village: 'Sunken Keel' }) })
    expect(photoNames(undefined, '')).toEqual({ name: photoText('viewNone') })
  })
})

describe('the line of sight (shared by the spyglass and the photo subjects)', () => {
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


const frame = (o: Partial<Frame>): Frame => ({ mapOpen: false, held: new Set(), pressed: new Set(), throttle: 0, brake: 0, ...o })
describe('the controls (Q678)', () => {
  it('Square / F is the photo in glass mode and the pirate aim in play; there is no photo panel mode any more', () => {
    expect(decide(frame({ glass: true, pressed: new Set(['aim']) })).glass.photo).toBe(true)
    expect(decide(frame({ glass: true })).glass.photo).toBe(false)
    expect(decide(frame({ pressed: new Set(['aim']) }))).toMatchObject({ mode: 'play', openAim: true })
    expect(decide(frame({ pressed: new Set(['aim']) })).glass.photo).toBe(false)
  })
})

describe('the wiring in main.ts (source pins)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('the photo panel is gone: no openPhoto, no drawPhoto, no Photo hint, Square in the wild is only the pirate aim', () => {
    for (const w of ['function openPhoto(', 'function stepPhoto(', 'function closePhoto(', 'drawPhoto({', 'photoReadyNow', 'hintPhoto', 'photoAvailable']) expect(src, w).not.toContain(w)
    expect(src).toMatch(/if \(act\.openAim && !glass\.on && !fight\?\.aim && !fight\?\.show\) \{ if \(aimNow\) openAim\(aimNow\); else if \(aimBase\) openAim\('base'\); else uiPlay\('back'\) \}/)
  })
  it('the shutter needs the camera Harold gave, decides subject or free from the centred thing within TUNING.photo.range, and a subject photo of Chubs moves his quest on through takePhoto', () => {
    expect(src).toMatch(/function takeGlassPhoto\(\): void \{[^]*?shutterReady\(cameraNow\(\), glass\.on/)
    expect(src).toMatch(/decidePhoto\(p \? \{ key: p\.cand\.key, dist: p\.dist \} : undefined, TUNING\.photo\.range\)/)
    expect(src).toMatch(/if \(shot\.kind === 'subject'\) takePhoto\(shot\.key as SubjectKey, verdict === 'choose', p\?\.cand\)\s*else takeFreePhoto\(p\?\.cand, eye\)/)
    expect(src).toMatch(/photoText\('notKept'\)/) // (the outcome that must not be silent)
    expect(src).not.toMatch(/photographerNow|charPerksNow|photoRangeNow|ensurePhotoJob/) // (the Photographer is gone)
    expect(src).toMatch(/if \(act\.glass\.photo\) takeGlassPhoto\(\)/)
    expect(src).toMatch(/keepPhoto\(seed, ROLL_NEW, name, blob, short\)/)
    expect(src).toMatch(/touch\.photoOn = glass\.on && cameraNow\(\) && !retake/)
  })
  it('the flash is not drawn over the pause menu or the map, and pausing ends it', () => {
    expect(src).toMatch(/if \(photoFlash >= 0 && !pause\.paused && !pause\.map\) drawFlash/); expect(src).toMatch(/listsOff\(\); photoFlash = -1;/)
  })
  it('choosing the quest of Harold in the Logbook has its own toast; the quest rows are built once; the subjects are seen through the shared line of sight', () => {
    expect(src).toMatch(/r\.kind === 'harold' \|\| r\.kind === 'builder' \|\| r\.kind === 'operator' \? capFirst\(characterText\('toastSet', \{ what: r\.what \?\? '' \}\)\)/) // (capitalized: 'the fallen lighthouse' starts the toast)
    expect((src.match(/characterQuestRows\(\)/g) ?? []).length).toBe(2)
    expect(src).toMatch(/sightHidden\(SEED, eye\.x, eye\.y, eye\.z, c, colliders/)
    expect(src).toMatch(/glassButtonName\(\), edithNow\(\)\) : \[\]/); expect(readFileSync('src/sim/quests.ts', 'utf8')).toMatch(/characterText\('questChubsNote', \{ button \}\)/) // (the quest's note points at the spyglass)
  })
  it('the shutter calls the capture hook before the flash, Harold pays on the return talk only (through earn, kind photo) and the characters are saved', () => {
    expect(src).toMatch(/function takePhoto\(key: SubjectKey, choose = false, cand\?: \{[^}]*\}\): void \{\s*onPhotoTaken\(key, choose, cand\)\s*photoFlash = 0/)
    expect(src).toMatch(/function haroldShow\(\): void \{[^]*?earnCoins\('harold', TUNING\.characterRoles\.harold\.pay\)/); expect(src).not.toMatch(/function takePhoto[^]{0,500}earnCoins/); expect(src).toMatch(/saveCharacters\(world\.seed, charStates\)/)
    expect(src).toMatch(/extra: \[\.\.\.photoRows0/) // (Q239: the race requests join the characters' rows)
  })
  it('the glass hides the own boat and brings it back on close, exitToTitle (through closeGlass) and loadScene', () => {
    expect(src).toMatch(/function hideOwnBoat\(on: boolean\): void \{\s*if \(isShipTier\(playerVessel\)\) showDeep\(ship, !on\)\s*setShipLanternsHidden\(on\)[^\n]*\n\s*setShipFlamesOut\(on \|\| glass\.on \|\| !!glassFly\)/) // (the post goes with the hull; the flame stays out while a glass or its flight is on: off first, on last)
    expect(src).toMatch(/startGlass\(glass[^]*?freeze\.battle = true\s*if \(camPoseNow\) \{ glassFly = startFly\('in', camPoseNow, glassFly\); setShipFlamesOut\(true\) \}[^\n]*\n\s*else hideOwnBoat\(true\)/) // (the flight up; without a camera pose yet: at once)
    expect(src).toMatch(/function closeGlass\([^)]*\): void \{\s*closeRetake\(\)[^\n]*\s*endGlass\(glass\)\s*if \(!silent && camPoseNow\) glassFly = startFly\('out', camPoseNow, glassFly\)[^\n]*\n\s*else \{ glassFly = undefined; hideOwnBoat\(false\) \}/)
    expect(src).toMatch(/if \(flyDone\(glassFly\)\) \{ const d = glassFly\.dir; glassFly = undefined; hideOwnBoat\(d === 'in'\) \}/) // (the flight's end shows or hides the boat for good)
    expect(src).toMatch(/glassFly = undefined; glass = newGlass\(\); if \(wasGlass\) hideOwnBoat\(false\)/) // loadScene
    expect(src).toMatch(/const ownBoatHidden = \(\): boolean => \(glassFly \? boatHidden\(glassFly\) : glass\.on\)/)
    expect(src).toMatch(/const drawn = !isShipTier\(playerVessel\) && !ownBoatHidden\(\) \?/) // the dinghy / sailboat hull
    expect(src).toMatch(/if \(playerVessel === 'sailboat' && !ownBoatHidden\(\)\) add\('player'/) // its sail logo
    expect(src).toMatch(/isShipTier\(playerVessel\) && !fight && !ownBoatHidden\(\), playerVessel\)/) // the cannons
    expect(src).toMatch(/if \(!glass\.on && !glassFly\) drawShipLanterns\(/) // the lantern glows
    expect(readFileSync(new URL('../src/render/shipLanterns.ts', import.meta.url), 'utf8')).toMatch(/submitTorches\('ship', flames, hidden \|\| flameOut \? 0 : level/) // (Pavel 2026-11-25: the flame alone goes out for the flight)
    expect(src).toMatch(/characterView\.update\(ownBoatHidden\(\) \|\| \(lookS\.on && lookS\.view === 'boat'\) \? reqs\.filter\(\(r\) => !r\.key\.startsWith\('player:'\)\) : reqs/) // the crew and characters on deck
  })
})

describe('Q676 / Q674: what the shutter does with the shelf', () => {
  const full = Array.from({ length: 30 }, (_, i) => ({ key: `roll:${i + 1}` })), chubs = [{ key: 'chubs' }, { key: 'roll:1' }]
  it('a free photo with a full roll is refused; with room it is taken; a subject is never refused', () => {
    expect(decideShutter({ kind: 'free' }, full)).toBe('refuse'); expect(decideShutter({ kind: 'free' }, full.slice(1))).toBe('take'); expect(decideShutter({ kind: 'free' }, [])).toBe('take')
    expect(decideShutter({ kind: 'subject', key: 'lh:0' }, full)).toBe('take') // (a full roll does not stop a subject photo)
  })
  it('a subject photo of a subject that already has one asks which to keep; a first one is stored straight away', () => {
    expect(decideShutter({ kind: 'subject', key: 'chubs' }, chubs)).toBe('choose'); expect(decideShutter({ kind: 'subject', key: 'lh:0' }, chubs)).toBe('take'); expect(decideShutter({ kind: 'subject', key: 'chubs' }, [])).toBe('take')
  })
  it('where nothing is kept (a test scene, Utopia, no store) nothing is refused or asked', () => {
    expect(decideShutter({ kind: 'free' }, full, false)).toBe('take'); expect(decideShutter({ kind: 'subject', key: 'chubs' }, chubs, false)).toBe('take')
  })
  it('the shutter waits while a retake choice is up', () => {
    expect(shutterReady(true, true, false)).toBe(true); expect(shutterReady(true, true, false, true)).toBe(false)
  })
})

describe('Q674 / Q676: the wiring in main.ts, controls and touch (source pins)', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  const frame = (o: Partial<Frame> = {}): Frame => ({ title: false, mapOpen: false, quests: false, paused: false, glass: true, held: new Set(), pressed: new Set(), throttle: 0, brake: 0, ...o } as Frame)
  it('the shutter refuses a full roll at once (notice + the back sound, no photo, no flash) and a second subject photo opens the retake choice', () => {
    expect(src).toMatch(/if \(verdict === 'refuse'\) \{ notify\(photoText\('rollFull'\), 3\); uiPlay\('back'\); return \}/)
    expect(src).toMatch(/const verdict = decideShutter\(shot, shelfCache\(\), shelfKept\(\)\)/)
    expect(src).toMatch(/function resolveRetake\(keepNew: boolean\): void \{[^]*?if \(keepNew && r\.blob\) keepPhoto\(r\.seed, r\.key, r\.name, r\.blob, r\.short\)[^]*?closeRetake\(\)/) // (keep the old one: the new blob is just dropped)
    expect(src).toMatch(/if \(retake\) \{[^\n]*\n\s*const eye = lookS\.on && lookPose \? lookPose\.eye : glassEyeNow\(\)\n\s*lookPose = \{ eye, at: lookTarget\(eye, glass\.yaw, glass\.pitch\) \}\n\s*stepRetake\(act\); return/) // (no aim, zoom or shutter meanwhile; the view's pose is kept: the look-around block clears lookPose every tick)
    expect(src).toMatch(/if \(glass\.on && retake && act\.glass\.close\) resolveRetake\(false\)/) // (Circle / Esc / Backspace / Y / R3 / touch Back = keep the old one, also before the pictures are ready)
    expect(src).toMatch(/if \(shelfKept\(\) && !shelfKnown\(\)\) \{ refreshShelf\(\); uiPlay\('back'\); return \}/) // (the shelf not read yet: the shutter waits)
    expect(src).toMatch(/touch\.glassChoice = glass\.on && !!retake\?\.ready/)
    expect(src).toMatch(/const RETAKE_SPEC: MenuSpec = \{.*label: photoText\('keepNew'\).*label: photoText\('keepOld'\).*choose: 'press'/) // (a single press, 'Keep the new one' first)
  })
  it('the Logbook\'s opened photo has a HELD Delete row that removes the record and refocuses the list', () => {
    expect(src).toMatch(/tab === 'photos' && !!photosView && r\.id === PHOTO_DELETE_ROW\) \|\| \(tab === 'personnel' && BOOK_LETGO_ROW\.test\(r\.id\)\) \? \{ \.\.\.r, choose: 'hold'/)
    expect(src).toMatch(/if \(photosView\) \{ if \(r\.id === PHOTO_DELETE_ROW\) deleteOpenPhoto\(\)/)
    // Pavel 2026-11-25: on an opened photo (or Almanac entry) Left / Right reach the Delete button beside Back; only the bumpers switch tabs there
    expect(src).toMatch(/const side = !!view && view\.rects\.buttons\.length > 1/)
    expect(src).toMatch(/const tabStep = side \? act\.quests\.bumper \?\? 0 : act\.quests\.tab/)
    expect(src).toMatch(/move: side \? \(act\.quests\.move \|\| \(act\.quests\.side \?\? 0\)\) as -1 \| 0 \| 1 : act\.quests\.move/)
    expect(src).toMatch(/function deleteOpenPhoto\(\): void \{[^]*?focusAfterDelete\(shelf\.recs, key\)[^]*?photoStore\.del\(seed, key\)/)
    expect(src).toMatch(/shelfNow = undefined; closeRetake\(\)/) // (New game forgets the cached shelf)
  })
  it('the glass reports the retake choice\'s input: D-pad / arrows Left / Right move (the buttons sit side by side, Q713), Cross / Enter hold; off elsewhere', () => {
    const a = decide(frame({ pressed: new Set(['menuRight']), held: new Set(['doHold']) })); expect(a.mode).toBe('glass'); expect(a.glass.choice).toEqual({ move: 1, hold: true })
    expect(decide(frame({ pressed: new Set(['menuLeft']) })).glass.choice.move).toBe(-1); expect(decide(frame({ pressed: new Set(['menuUp', 'menuDown']) })).glass.choice.move).toBe(0); expect(decide(frame({ glass: false })).glass.choice).toEqual({ move: 0, hold: false })
    expect(retakeFooter('back')).toMatch(/^Left \/ Right: select/)
  })
})

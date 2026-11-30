// Q342 wiring in main.ts and the glass (source pins, like raceWiring.test.ts): load / save guards, the reset key, the night expression, the pirate subject, the Mayor's info gates.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SCENES } from '../src/sim/testScenes.ts'

const src = readFileSync('src/main.ts', 'utf8'), ui = readFileSync('src/sim/photoUi.ts', 'utf8')

describe('main.ts wiring (Q342)', () => {
  it('the requests are loaded only in free sailing (not Utopia, not a scene) and saved only there', () => {
    expect(src).toMatch(/photoBook = persistent && world && !UTOPIA \? loadPhotoRequests\(world\.seed\) : emptyPhotoBook\(\)/)
    expect(src).toMatch(/const savePhotoReqNow = \(\): void => \{ if \(persistent && world && !UTOPIA && !SCENE\) savePhotoRequests\(world\.seed, photoBook\) \}/)
  })
  it('reset everything clears them (the trophies, Q802, and the lighthouse lumber pile after them, Q769: the 31st key)', () => {
    expect(src).toMatch(/clearRaces\(seed\), clearPhotoRequests\(seed\), clearTrophies\(seed\), clearRepairPile\(seed\), clearNamed\(seed\), clearBase\(seed\)\]\.every\(Boolean\) \/\/ all thirty-three run/)
  })
  it('a shot is credited at the shutter by its kind; a night request needs the night factor of the day clock at the tuned minimum', () => {
    expect(src).toMatch(/const kind = kindOfSubject\(key\)/)
    expect(src).toMatch(/photoBook = creditPhoto\(photoBook, kind, daylightAt\(ghostClock\(\)\)\.night >= TUNING\.photoRequests\.nightMin, /)
    expect(src).toMatch(/\n  creditPhotoRequests\(key\)\n\}/) // (after Harold's step, whether or not it moved)
  })
  it('the Mayor\'s info needs the camera and is never at a houseboat village or in the shout form; the ladder kinds come from the seed alone', () => {
    expect(src).toMatch(/if \(!world \|\| !cameraNow\(\) \|\| marinaOfVi\(vi\) !== undefined\) return undefined/)
    expect(src).toMatch(/const p = i && !i\.marina && !i\.shout \? photoInfoNow\(dock\.vi\) : undefined/)
    const kinds = src.slice(src.indexOf('function photoKindsNow'), src.indexOf('const photoLadderNow'))
    expect(kinds).toContain('getLighthouses(w.seed)'); expect(kinds).not.toMatch(/lighthouseList|agents\.|traffic|pirates\.ships|sim\./)
  })
  it('the Mayor rows run the accept and the show; the take step is activated as a quest with the pq: prefix', () => {
    expect(src).toContain("else if (e.row === 'photoAsk') photoAskRow()"); expect(src).toContain("else if (e.row === 'photoShow') photoShowRow()")
    expect(src).toContain('activateQuest(`pq:take:${g}:`')
    expect(src).toContain("earnCoins('photo', r.pay, dock.vi)")
    expect(src).toMatch(/raceBook\.requests\.length \|\| photoBook\.requests\.length \|\| namedBook\.seen\.length \|\| baseRows\.length \? \{ extra: \[\.\.\.photoRows0, \.\.\.raceQuestRowsNow\(\), \.\.\.photoQuestRowsNow\(\), \.\.\.\(baseDown\(storyFlags\) \? \[\] : namedQuestRows\(/)
  })
  it('villageInfoNow merges the photo info even without a race (dropping it fails here)', () => {
    expect(src).toMatch(/return i && \(r \|\| p \|\| t \|\| b\) \? \{ \.\.\.i, \.\.\.\(r \? \{ race: r \} : \{\}\), \.\.\.\(p \? \{ photo: p \} : \{\}\), \.\.\.\(t \? \{ trophy: t \} : \{\}\), \.\.\.\(b \? \{ bounty: b \} : \{\}\) \} : i/)
  })
  it('accepting activates a quest waypoint only for a HOMED kind (a roaming subject has no place to go to); the credit passes each giver\'s ladder; the ghost is a subject above TUNING.ghost.photoAlpha at Ghost.y + 3', () => {
    expect(src).toMatch(/if \(kind && HOMED\.has\(kind\)\) activateQuest\(`pq:take:\$\{g\}:`, '', true\)/)
    expect(src).not.toMatch(/\n  activateQuest\(`pq:take:/)
    expect(src).toMatch(/creditPhoto\(photoBook, kind, [^\n]*, \(g\) => \{ const vi = giverVillage\(g\)/)
    expect(src).toMatch(/ghostNow\.alpha > TUNING\.ghost\.photoAlpha\) out\.push\(\{ key: 'ghost'[^\n]*y: ghostNow\.y \+ 3/)
    expect(src).toMatch(/photoKindsMemo\?\.world === world/)
  })
  it('the Mayor offers only what can be photographed NOW: the live predicate goes into the info, the accept and the waypoint step; sand fish are always doable', () => {
    expect(src).toContain('const photoDoableFor = (vi: number): Doable => distinctDoable(photoBook, mayorKey(vi), photoGiversNow(), photoDoableNow)') // (Q789: the info and the accept go through it, below)
    const d = src.slice(src.indexOf('const photoDoableNow'), src.indexOf('const photoDoableNow') + 900)
    expect(d).toMatch(/case 'ship': return traffic\.ships\.some\(\(t\) => !\/\^\(pirate\|ghost\)\/\.test\(t\.hull\)\)/); expect(d).toContain("case 'sandfish': return true"); expect(d).toContain('case \'ghost\': return ghostOn')
  })
  it('the glass hands the pirate it saw to the shutter (the photo is named by it); decidePhoto maps every pirate to the one subject', () => {
    expect(src).toMatch(/takePhoto\(shot\.key as SubjectKey, verdict === 'choose', p\?\.cand\)/)
    expect(src).toMatch(/const c = cand \?\? photoCandidates\(\)\.find/)
    expect(ui).toMatch(/subject', key: subjectKeyOf\(pick\.key\)/)
  })
  it('the ghost, the big cats and the sand fish are photo candidates; pirates stay glass-only', () => {
    const cands = src.slice(src.indexOf('function photoCandidates'), src.indexOf('const capFirst'))
    expect(cands).toContain("key: 'ghost'"); expect(cands).toContain('`bigcat:${k.id}`'); expect(cands).toContain("key: 'sandfish'"); expect(cands).not.toContain('pirate:')
  })
  it('Q789: the Mayor row and accepting use the distinct offers of every real Mayor', () => {
    expect(src).toContain('photoInfoFor(photoBook, mayorKey(vi), photoLadderNow(vi), photoDoableFor(vi))')
    expect(src).toContain('acceptPhotoRequest(photoBook, g, photoLadderNow(dock.vi), photoDoableFor(dock.vi))')
    expect(src).toMatch(/const photoGiversNow = [^\n]*discovery\.found\.includes\(i\)/) // (Pavel 2026-11-29: "Found villages only")
  })
  it('Q785: only the fallen lighthouse is a photo-request subject (credit, kinds, doable, waypoint) and the glass names it apart', () => {
    expect(src).toContain("const lh = kind === 'lh' ? lighthouseList[Number(key.slice(3))] : undefined")
    expect(src).toContain("if (kind === 'lh' && !(lh && isFallen(lh))) return")
    expect(src).toContain("if (getLighthouses(w.seed).some((l) => l.broken)) kinds.add('lh')")
    expect(src).toContain("case 'lh': return lighthouseList.some(isFallen)")
    expect(src).toContain("if (kind === 'lh') return nearestOf(lighthouseList.filter(isFallen), x, z)")
    expect(src).toContain("characterText(isFallen(l) ? 'subjLighthouseFallen' : 'subjLighthouse')")
  })
  it('the photo-request scenes: docked Mayor screens (mayor, show) and the fallen lighthouse at noon; scenePhotoSetup gives Harold\'s camera in memory only', () => {
    const sc = SCENES.filter((x) => x.photoReq && !x.photoReq.kind && x.photoReq.at !== 'camera') // (the Q801 / Q802 scenes, with a kind or the camera alone, are in test/photoKinds.test.ts)
    expect(sc.map((x) => `${x.name}:${x.photoReq!.at}`)).toEqual(['photo-mayor:mayor', 'photo-show:show', 'photo-ruins:ruins'])
    expect(sc[2]!.start).toBe('lighthouse'); expect(sc[2]!.time).toEqual({ at: 'noon', plus: 0 })
    expect(src).toMatch(/if \(sc\?\.photoReq && world\) scenePhotoSetup\(sc\)/)
    expect(src).toMatch(/function scenePhotoSetup[^]*?charStates = withHaroldStage\(charStates, 3\)/)
    expect(src).toMatch(/SCENE\?\.photoReq\?\.at === 'mayor' \|\| SCENE\?\.photoReq\?\.at === 'show'( \|\| SCENE\?\.trophy\?\.at === 'mayor')?( \|\| SCENE\?\.builder\?\.at === 'mayor')?( \|\| SCENE\?\.operator\?\.at === 'mayor')? \? 'mayor' : 'top'/)
    expect(src).toContain('photoRequests: () =>')
  })
  it('Q342 (Pavel 2026-11-27): a pirate is photographed by its SIZE: one generic entry each for small, medium and large', () => {
    const m = readFileSync('src/main.ts', 'utf8')
    expect(m).toMatch(/const PIRATE_SIZE: Record<string, 'small' \| 'medium' \| 'large'> = \{ pirateSmall: 'small', pirateMedium: 'medium', pirateLarge: 'large' \}/)
    expect(m).toContain('key: `pirate:${PIRATE_SIZE[q.hull]}:${q.id}`')
  })
})

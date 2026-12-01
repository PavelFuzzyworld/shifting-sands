// Saves and loads the map progress (discovered villages + explored cells) in localStorage, one entry per world seed.
// Every storage call is wrapped: private windows, blocked storage and full quotas just mean nothing is saved or loaded.
import { agentsStorageKey, agentsStorageKeyV1, decodeAgents, type WorldAgents } from './sim/agents.ts'
import { decodeTraffic, trafficStorageKey, type Traffic } from './sim/traffic.ts'
import type { Route } from './sim/routes.ts'
import { decodeFelled, encodeFelled, felledKey, type Felled } from './sim/trees.ts'
import { decodeLogs, encodeLogs, logsKey, type Log } from './sim/logs.ts'
import { decodeWeather, encodeWeather, weatherKey, type Weather } from './sim/dust.ts'
import { decodeTrains, encodeTrains, trainsKey, type TrainsState } from './sim/trains.ts'
import type { TrainCtx } from './sim/trainWorld.ts'
import { decodeRun, encodeRun, runKey, type CameraSave, type RideSave, type RunState } from './sim/runState.ts'
import type { ShipState } from './sim/shipPhysics.ts'
import { decodeEventLog, encodeEventLog, eventLogKey, type LogEvent } from './sim/eventLog.ts'
import { decodeDockProgress, dockProgressKey, encodeDockProgress, newDockProgress, type DockProgress } from './sim/dockProgress.ts'
import { decodeMet, decodeOwed, encodeMet, encodeOwed, metKey, owedKey } from './sim/ownReward.ts'
import { decodeRescue, emptyRescue, encodeRescue, rescueKeyV2, rescuedKey, type RescueState } from './sim/stranded.ts'
import { decodeProgress, encodeProgress, progressKey, type Progress } from './sim/explored.ts'
import { decodeTrails, encodeTrails, trailsKey, trailsKeyV1, TRAILS_PREFIXES } from './sim/sandTrailSave.ts'
import type { TrailChunk, Trails } from './sim/sandTrails.ts'
import { decodeWaypoint, encodeWaypoint, waypointKey, type Waypoint } from './sim/waypoint.ts'
import { TUNING } from './sim/tuning.ts'
import { decodePlayerLogo, encodePlayerLogo, playerLogoKey, type Logo } from './sim/logos.ts'
import { decodeStory, encodeStory, storyKey, type StoryFlags } from './sim/story.ts'
import { almanacKey, decodeAlmanac, encodeAlmanac, type AlmanacState } from './sim/almanac.ts'
import { decodeVessel, encodeVessel, vesselKey, type SavedVessel, type Vessel } from './sim/vessel.ts'
import { decodePirates, encodePirates, piratesKey, type Pirate, type Pirates } from './sim/pirates.ts'
import { decodeNamed, encodeNamed, namedKey, type NamedBook } from './sim/namedPirates.ts'
import { baseKey, decodeBase, encodeBase, type BaseState } from './sim/baseSave.ts'
import { decodeStorms, encodeStorms, stormsKey, type Storms } from './sim/storms.ts'
import { decodeFinds, emptyFinds, encodeFinds, findsKey, type FindsState } from './sim/finds.ts'
import { decodeSaved, encodeSaved, fightKey, LOSS_PENDING, lossKey, lossPendingOf, type SavedFight } from './sim/fightSave.ts'
import { BASE_SKILLS, decodeSkills, encodeSkills, skillsKey, type SkillSet } from './sim/skills.ts'
import { cargoKey, decodeCargo, emptyCargo, encodeCargo, type Cargo } from './sim/goods.ts'
import { decodePurse, emptyPurse, encodePurse, purseKey, type Purse } from './sim/purse.ts'
import { decodeHires, encodeHires, hiresKey } from './sim/hiring.ts'
import { charactersKey, decodeCharacters, encodeCharacters, type CharacterId, type CharState } from './sim/characters.ts'
import { decodeRepairPile, encodeRepairPile, repairPileKey } from './sim/lighthouseRepair.ts'
import { decodeRaces, encodeRaces, racesKey } from './sim/raceSave.ts'
import { decodePhotoRequests, encodePhotoRequests, photoRequestsKey } from './sim/photoRequestSave.ts'
import { emptyPhotoBook, type PhotoBook } from './sim/photoRequests.ts'
import { decodeTrophies, encodeTrophies, trophiesKey } from './sim/trophySave.ts'
import { emptyTrophyBook, type TrophyBook } from './sim/trophies.ts'
import { emptyRaceBook, type RaceBook } from './sim/raceRequests.ts'
import { decodeScatter, emptyScatter, encodeScatter, scatterKey, type ScatterState } from './sim/scatter.ts'
import { UI_KEY, decodeUi, encodeUi, type UiState } from './sim/uiRestore.ts'
import { PERF_STORAGE_KEY, decodePerfSave, encodePerfSave, type PerfSave } from './sim/perfSave.ts'

export function loadProgress(seed: number, villageCount: number): Progress | undefined {
  try {
    return decodeProgress(localStorage.getItem(progressKey(seed)), villageCount)
  } catch {
    return undefined
  }
}

export function saveProgress(seed: number, p: Progress): boolean {
  try {
    localStorage.setItem(progressKey(seed), encodeProgress(p))
    return true
  } catch {
    return false // no storage: the game goes on without saving
  }
}

/** Forgets the saved progress of a world seed (New game). Returns false when storage is unavailable. */
export function clearProgress(seed: number): boolean {
  try {
    localStorage.removeItem(progressKey(seed))
    return true
  } catch {
    return false
  }
}

/** The palms the ship has torn down in a world seed (Q222), kept apart from the map progress. Empty when nothing is saved or storage is unavailable. */
export function loadFelled(seed: number): Felled {
  try {
    return decodeFelled(localStorage.getItem(felledKey(seed)))
  } catch {
    return new Map()
  }
}

export function saveFelled(seed: number, felled: ReadonlyMap<string, number>): boolean {
  try {
    localStorage.setItem(felledKey(seed), encodeFelled(felled))
    return true
  } catch {
    return false
  }
}

export function clearFelled(seed: number): boolean {
  try {
    localStorage.removeItem(felledKey(seed))
    return true
  } catch {
    return false
  }
}

/** The lumber logs lying in a world seed (Q473, src/sim/logs.ts), kept apart from the felled palms. Empty when nothing is saved or storage is unavailable. */
export function loadLogs(seed: number): Log[] {
  try {
    return decodeLogs(localStorage.getItem(logsKey(seed)))
  } catch {
    return []
  }
}

export function saveLogs(seed: number, logs: readonly Log[]): boolean {
  try {
    localStorage.setItem(logsKey(seed), encodeLogs(logs))
    return true
  } catch {
    return false
  }
}

export function clearLogs(seed: number): boolean {
  try {
    localStorage.removeItem(logsKey(seed))
    return true
  } catch {
    return false
  }
}

/** The trade ships' positions in a world seed (Q259, free sailing only). Undefined when nothing usable is saved: nothing, unreadable, another version, another world (the key) or another number of ships. */
export function loadTraffic(seed: number, key: string, routes: readonly Route[], dormant?: (r: Route) => boolean, perRoute?: number): Traffic | undefined {
  try {
    return decodeTraffic(localStorage.getItem(trafficStorageKey(seed)), key, routes, dormant, perRoute)
  } catch {
    return undefined
  }
}

export function saveTraffic(seed: number, text: string): boolean {
  try {
    localStorage.setItem(trafficStorageKey(seed), text)
    return true
  } catch {
    return false
  }
}

/**
 * Q373 (the main menu): is this a RETURNING player? True when a run save exists for this world seed (the ship's place and the day clock; every play session writes one, and New game clears it).
 * The one place that decides it. Read it before anything of this session can write a save (src/main.ts does, at start-up).
 */
export function hasSavedWorld(seed: number, limit: number): boolean {
  return loadRun(seed, limit) !== undefined
}


/** The player's ship and the day clock from the last session in this world seed (free sailing only), or undefined. `limit` is the world's half size. */
export function loadRun(seed: number, limit: number): RunState | undefined {
  try {
    return decodeRun(localStorage.getItem(runKey(seed)), limit)
  } catch {
    return undefined
  }
}

export function saveRun(seed: number, ship: ShipState, dayTime: number, camera?: CameraSave, hull?: number, ride?: RideSave, sand?: number): boolean {
  try {
    localStorage.setItem(runKey(seed), encodeRun(ship, dayTime, camera, hull, ride, sand))
    return true
  } catch {
    return false
  }
}

export function clearRun(seed: number): boolean {
  try {
    localStorage.removeItem(runKey(seed))
    return true
  } catch {
    return false
  }
}

/** Forgets the saved ship positions of a world seed (New game). */
export function clearTraffic(seed: number): boolean {
  try {
    localStorage.removeItem(trafficStorageKey(seed))
    return true
  } catch {
    return false
  }
}

/** The waypoint of a world seed (the map cursor's WP, 2026-11-14): a point or none. Free sailing only (scenes hold theirs in memory). */
export function loadWaypoint(seed: number): Waypoint | null {
  try {
    return decodeWaypoint(localStorage.getItem(waypointKey(seed))) ?? null
  } catch {
    return null
  }
}

/** Saves the waypoint, or removes the entry when there is none. */
export function saveWaypoint(seed: number, w: Waypoint | null): boolean {
  try {
    if (w) localStorage.setItem(waypointKey(seed), encodeWaypoint(w))
    else localStorage.removeItem(waypointKey(seed))
    return true
  } catch {
    return false
  }
}

/** Forgets the saved waypoint of a world seed (New game). */
export function clearWaypoint(seed: number): boolean {
  try {
    localStorage.removeItem(waypointKey(seed))
    return true
  } catch {
    return false
  }
}

/** The rescue state of a world seed (Q274 slice 3, Q280): the travellers aboard (site ids in the order they joined) and those taken home. A saved v2 state wins; an old v1 list (everyone was aboard) is read as all aboard. Empty lists when nothing is saved or storage is unavailable. */
export function loadRescue(seed: number, count: number): RescueState {
  try {
    const v2 = localStorage.getItem(rescueKeyV2(seed))
    return decodeRescue(v2 ?? localStorage.getItem(rescuedKey(seed)), count)
  } catch {
    return emptyRescue()
  }
}

/** Q621: the rewards owed (src/sim/ownReward.ts), under their own key. */
export function loadOwed(seed: number, count: number): number[] { try { return decodeOwed(localStorage.getItem(owedKey(seed)), count) } catch { return [] } }
export function saveOwed(seed: number, owed: readonly number[]): boolean {
  try { if (owed.length) localStorage.setItem(owedKey(seed), encodeOwed(owed)); else localStorage.removeItem(owedKey(seed)); return true } catch { return false }
}
/** Q621: who the player was told of at which village (once per person per village). */
export function loadMet(seed: number, count: number, villages: number): [number, number][] { try { return decodeMet(localStorage.getItem(metKey(seed)), count, villages) } catch { return [] } }
export function saveMet(seed: number, met: readonly (readonly [number, number])[]): boolean { try { localStorage.setItem(metKey(seed), encodeMet(met)); return true } catch { return false } }

/** Saves the v2 state (the old v1 key is dropped: its list is in the new one). */
export function saveRescue(seed: number, r: RescueState): boolean {
  try {
    localStorage.setItem(rescueKeyV2(seed), encodeRescue(r))
    try { localStorage.removeItem(rescuedKey(seed)) } catch { /* the new key is what counts */ }
    return true
  } catch {
    return false
  }
}

export function clearRescue(seed: number): boolean {
  try {
    localStorage.removeItem(rescueKeyV2(seed))
    localStorage.removeItem(rescuedKey(seed))
    localStorage.removeItem(owedKey(seed)) // (Q621: the reward owed and who has been told about whom live beside it; a reset clears them with it)
    localStorage.removeItem(metKey(seed))
    return true
  } catch {
    return false
  }
}

/** The sand trails of a world seed (Q285, free sailing only), as chunks to restore. Empty when nothing usable is saved. */
export function loadTrails(seed: number): TrailChunk[] {
  try {
    const v2 = decodeTrails(localStorage.getItem(trailsKey(seed)))
    return v2.length ? v2 : decodeTrails(localStorage.getItem(trailsKeyV1(seed))) // an older 64 x 64 save still loads (the next save writes v2 and removes it)
  } catch {
    return []
  }
}

/** Removes the saved trails of every seed but `seed` (any version), and the old-version trails of `seed` itself. */
function dropOtherTrails(seed: number): void {
  try {
    const mine = trailsKey(seed)
    const drop: string[] = []
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k !== mine && TRAILS_PREFIXES.some((p) => k.startsWith(p))) drop.push(k) }
    for (const k of drop) localStorage.removeItem(k)
  } catch {
    // no storage
  }
}

/** Saves the trails (one slot: other seeds' trails are removed first). A full quota keeps only the most recently painted chunks (fewer, then none): it never throws. */
export function saveTrails(seed: number, t: Trails): boolean {
  try {
    dropOtherTrails(seed) // one slot: the trails of other seeds (up to about 0.7 MB each) would fill the quota that the run, progress and settings need
    for (const keep of [TUNING.fx.trailChunks, 16, 4]) {
      try {
        localStorage.setItem(trailsKey(seed), encodeTrails(t, keep))
        return true
      } catch {
        // quota (or no storage): try fewer chunks
      }
    }
    return false
  } catch {
    return false
  }
}

export function clearTrails(seed: number): boolean {
  try {
    localStorage.removeItem(trailsKey(seed))
    localStorage.removeItem(trailsKeyV1(seed))
    return true
  } catch {
    return false
  }
}

/** The villagers' agents and the ghost's haunting of a world seed (Q293, free sailing only). Undefined when nothing usable is saved: nothing, unreadable, another version, or another layout (`layoutKey`: the villages' people changed). */
export function loadAgents(seed: number, layoutKey: string): WorldAgents | undefined {
  try {
    return decodeAgents(localStorage.getItem(agentsStorageKey(seed)), layoutKey)
  } catch {
    return undefined
  }
}

export function saveAgents(seed: number, text: string): boolean {
  try {
    localStorage.setItem(agentsStorageKey(seed), text)
    return true
  } catch {
    return false
  }
}

export function clearAgents(seed: number): boolean {
  try {
    localStorage.removeItem(agentsStorageKey(seed))
    localStorage.removeItem(agentsStorageKeyV1(seed))
    return true
  } catch {
    return false
  }
}

/** The dust weather of a world seed (Q235, free sailing only), or undefined when nothing usable is saved. */
export function loadWeather(seed: number): Weather | undefined {
  try {
    return decodeWeather(localStorage.getItem(weatherKey(seed)))
  } catch {
    return undefined
  }
}

export function saveWeather(seed: number, w: Weather): boolean {
  try {
    localStorage.setItem(weatherKey(seed), encodeWeather(w))
    return true
  } catch {
    return false
  }
}

export function clearWeather(seed: number): boolean {
  try {
    localStorage.removeItem(weatherKey(seed))
    return true
  } catch {
    return false
  }
}

/** The Ridge Line's trains and passengers of a world seed (Q260, free sailing only), or undefined when nothing usable is saved or the saved state is of another world. */
export function loadTrains(seed: number, ctx: TrainCtx): TrainsState | undefined {
  try {
    return decodeTrains(localStorage.getItem(trainsKey(seed)), ctx)
  } catch {
    return undefined
  }
}

export function saveTrains(seed: number, st: TrainsState): boolean {
  try {
    localStorage.setItem(trainsKey(seed), encodeTrains(st))
    return true
  } catch {
    return false
  }
}

export function clearTrains(seed: number): boolean {
  try {
    localStorage.removeItem(trainsKey(seed))
    return true
  } catch {
    return false
  }
}

/** The performance monitor's saved quality level and history (Q294; shift.perf.v1). Undefined when nothing usable is saved or storage is blocked. */
export function loadPerfSave(): PerfSave | undefined {
  try {
    return decodePerfSave(localStorage.getItem(PERF_STORAGE_KEY))
  } catch {
    return undefined
  }
}

export function savePerfSave(p: PerfSave): boolean {
  try {
    localStorage.setItem(PERF_STORAGE_KEY, encodePerfSave(p))
    return true
  } catch {
    return false
  }
}

/** The open screen (pause menu / map) in sessionStorage: it survives a reload of the tab, not a closed tab (Q313, src/sim/uiRestore.ts). Never throws. */
export function loadUi(seed: number, rows: number): UiState | undefined {
  try { return decodeUi(sessionStorage.getItem(UI_KEY), seed, rows) } catch { return undefined }
}
export function saveUi(s: UiState | undefined): void {
  try { const e = encodeUi(s); if (e === null) sessionStorage.removeItem(UI_KEY); else sessionStorage.setItem(UI_KEY, e) } catch { /* no storage: nothing is restored */ }
}

/** The dock progression of a seed (Q338, src/sim/dockProgress.ts): the start state when nothing (or nothing readable) is saved. Never throws. */
export function loadDockProgress(seed: number): DockProgress {
  try { return decodeDockProgress(localStorage.getItem(dockProgressKey(seed))) } catch { return newDockProgress() }
}
/** Is there a dock progression save for this seed (Q470: an old world played before it existed has none)? */
export function hasDockProgress(seed: number): boolean {
  try { return localStorage.getItem(dockProgressKey(seed)) !== null } catch { return false }
}
export function saveDockProgress(seed: number, p: DockProgress): boolean {
  try { localStorage.setItem(dockProgressKey(seed), encodeDockProgress(p)); return true } catch { return false }
}
export function clearDockProgress(seed: number): boolean {
  try { localStorage.removeItem(dockProgressKey(seed)); return true } catch { return false }
}

/** Q354: the event log of a world seed (free sailing only; scenes hold theirs in memory). [] when missing or unreadable. */
export function loadEvents(seed: number, villages: number): LogEvent[] {
  try {
    return decodeEventLog(localStorage.getItem(eventLogKey(seed)), villages)
  } catch {
    return []
  }
}

/** Saves the event log. */
export function saveEvents(seed: number, log: readonly LogEvent[]): boolean {
  try {
    localStorage.setItem(eventLogKey(seed), encodeEventLog(log))
    return true
  } catch {
    return false
  }
}

/** Forgets the event log of a world seed (New game). */
export function clearEvents(seed: number): boolean {
  try {
    localStorage.removeItem(eventLogKey(seed))
    return true
  } catch {
    return false
  }
}

/** The player's sail logo of a world seed (Q366), or undefined when none was chosen (the caller then uses defaultPlayerLogo). */
export function loadPlayerLogo(seed: number): Logo | undefined {
  try {
    return decodePlayerLogo(localStorage.getItem(playerLogoKey(seed)))
  } catch {
    return undefined
  }
}

export function savePlayerLogo(seed: number, l: Logo): boolean {
  try {
    localStorage.setItem(playerLogoKey(seed), encodePlayerLogo(l))
    return true
  } catch {
    return false
  }
}

/** Forgets the player's logo of a world seed (New game). */
export function clearPlayerLogo(seed: number): boolean {
  try {
    localStorage.removeItem(playerLogoKey(seed))
    return true
  } catch {
    return false
  }
}

/** The vessel the player sails in a world seed (Q505: the tier picked at a dock, `picked`; format-1 saves: the sailboat, the dinghy or the sand ship), or undefined when none was saved (the caller then decides by `startVessel`). */
export function loadVessel(seed: number): SavedVessel | undefined {
  try {
    return decodeVessel(localStorage.getItem(vesselKey(seed)))
  } catch {
    return undefined
  }
}

export function saveVessel(seed: number, v: Vessel, fleet?: Partial<Record<Exclude<Vessel, 'dinghy'>, number>>): boolean {
  try {
    localStorage.setItem(vesselKey(seed), encodeVessel(v, fleet))
    return true
  } catch {
    return false
  }
}

/** Forgets the saved vessel of a world seed (New game). */
export function clearVessel(seed: number): boolean {
  try {
    localStorage.removeItem(vesselKey(seed))
    return true
  } catch {
    return false
  }
}

/** Q376 slice 2: the pirates of a world (src/sim/pirates.ts), the fight in progress (src/sim/fightSave.ts, key battle:v2): one key each per seed. */
export function loadPirates(seed: number, routes: readonly Route[], limit: number, lineSeed?: number, withLines = true, withBands = true): Pirates | undefined {
  try { return decodePirates(localStorage.getItem(piratesKey(seed)), routes, limit, lineSeed, withLines, withBands) } catch { return undefined }
}
export function savePirates(seed: number, st: Pirates): boolean {
  try { localStorage.setItem(piratesKey(seed), encodePirates(st)); return true } catch { return false }
}
export function clearPirates(seed: number): boolean {
  try { localStorage.removeItem(piratesKey(seed)); return true } catch { return false }
}
/** Q771: the named pirate ships (src/sim/namedPirates.ts: Romulus, Little Horn, Ursula) of a world seed: what the player has seen / sunk / been paid for, and the ships themselves; their own key (older builds never read it, `encodePirates` leaves them out). Empty when nothing is saved or storage is unavailable. */
export function loadNamed(seed: number, limit: number, baseDestroyed = false): { book: NamedBook; ships: Pirate[] } {
  try { return decodeNamed(localStorage.getItem(namedKey(seed)), seed, limit, baseDestroyed) } catch { return decodeNamed(undefined, seed, limit, baseDestroyed) }
}
export function saveNamed(seed: number, book: NamedBook, st: Pirates): boolean {
  try { localStorage.setItem(namedKey(seed), encodeNamed(book, st)); return true } catch { return false }
}
export function clearNamed(seed: number): boolean {
  try { localStorage.removeItem(namedKey(seed)); return true } catch { return false }
}
/** Q772 S1: the pirate base's damage of a world seed (src/sim/baseSave.ts), or undefined when none is saved. `pieces` = how many pieces the base has now (a fallen id beyond it is dropped). */
export function loadBase(seed: number, pieces: number): BaseState | undefined {
  try { return decodeBase(localStorage.getItem(baseKey(seed)), pieces) } catch { return undefined }
}
export function saveBase(seed: number, s: BaseState): boolean {
  try { localStorage.setItem(baseKey(seed), encodeBase(s)); return true } catch { return false }
}
/** Forgets the base's damage of a world seed (New game / Reset). */
export function clearBase(seed: number): boolean {
  try { localStorage.removeItem(baseKey(seed)); return true } catch { return false }
}
/** Q439: the dust storms of a world seed (src/sim/storms.ts). Undefined when nothing (or junk) is saved. */
export function loadStorms(seed: number): Storms | undefined {
  try { return decodeStorms(localStorage.getItem(stormsKey(seed))) } catch { return undefined }
}
export function saveStorms(seed: number, st: Storms): boolean {
  try { localStorage.setItem(stormsKey(seed), encodeStorms(st)); return true } catch { return false }
}
export function clearStorms(seed: number): boolean {
  try { localStorage.removeItem(stormsKey(seed)); return true } catch { return false }
}
/** Q440: the finds taken and the ones storms uncovered (src/sim/finds.ts). Empty when nothing is saved. */
export function loadFinds(seed: number): FindsState {
  try { return decodeFinds(localStorage.getItem(findsKey(seed))) } catch { return emptyFinds() }
}
export function saveFinds(seed: number, st: FindsState): boolean {
  try { localStorage.setItem(findsKey(seed), encodeFinds(st)); return true } catch { return false }
}
export function clearFinds(seed: number): boolean {
  try { localStorage.removeItem(findsKey(seed)); return true } catch { return false }
}
export function loadFight(seed: number, limit: number): SavedFight | undefined {
  try { localStorage.removeItem(`shifting-sands:battle:v1:seed${seed}`); return decodeSaved(localStorage.getItem(fightKey(seed)), limit) } catch { return undefined } // (Q497: the turn-based Standoff's v1 save is dropped)
}
export function saveFight(seed: number, f: SavedFight): boolean {
  try { localStorage.setItem(fightKey(seed), encodeSaved(f)); return true } catch { return false }
}
export function clearFight(seed: number): boolean {
  try { localStorage.removeItem(fightKey(seed)); return true } catch { return false }
}
/** Q518: a loss still under its black scene (src/sim/fightSave.ts lossKey). */
export function loadLossPending(seed: number): boolean {
  try { return lossPendingOf(localStorage.getItem(lossKey(seed))) } catch { return false }
}
export function saveLossPending(seed: number): boolean {
  try { localStorage.setItem(lossKey(seed), LOSS_PENDING); return true } catch { return false }
}
export function clearLossPending(seed: number): boolean {
  try { localStorage.removeItem(lossKey(seed)); return true } catch { return false }
}

/** Q395: the people a lost fight scattered (src/sim/scatter.ts), one key per seed. Empty when nothing is saved. */
export function loadScatter(seed: number, count: number, villages: number, limit: number): ScatterState {
  try { return decodeScatter(localStorage.getItem(scatterKey(seed)), count, villages, limit) } catch { return emptyScatter() }
}
export function saveScatter(seed: number, s: ScatterState): boolean {
  try { localStorage.setItem(scatterKey(seed), encodeScatter(s)); return true } catch { return false }
}
/** Q405: the player's purse (coins, hired hands, ledger) of a world seed: its own key, empty when nothing is saved or storage is unavailable. `villages` bounds the hires' villages. */
export function loadPurse(seed: number, villages: number): Purse {
  let p = emptyPurse()
  try { p = decodePurse(localStorage.getItem(purseKey(seed))) } catch { /* empty */ }
  try { return { ...p, hires: decodeHires(localStorage.getItem(hiresKey(seed)), villages) } } catch { return p } // (Q657 S3: the hired hands have their own key; the purse's keeps `hires: []` for 0.7.0)
}
export function savePurse(seed: number, p: Purse): boolean {
  try { localStorage.setItem(purseKey(seed), encodePurse(p)); localStorage.setItem(hiresKey(seed), encodeHires(p.hires)); return true } catch { return false }
}
/** Forgets the purse of a world seed (New game). */
export function clearPurse(seed: number): boolean {
  try { localStorage.removeItem(purseKey(seed)); localStorage.removeItem(hiresKey(seed)); return true } catch { return false }
}
/** Q660: the characters' progress (src/sim/characters.ts) of a world seed: their own key (older builds never read it); nothing when nothing is saved or storage is unavailable. */
export function loadCharacters(seed: number): Map<CharacterId, CharState> {
  try { return decodeCharacters(localStorage.getItem(charactersKey(seed))) } catch { return new Map() }
}
export function saveCharacters(seed: number, c: ReadonlyMap<CharacterId, CharState>): boolean {
  try { localStorage.setItem(charactersKey(seed), encodeCharacters(c)); return true } catch { return false }
}
/** Forgets the characters' progress of a world seed (New game). */
export function clearCharacters(seed: number): boolean {
  try { localStorage.removeItem(charactersKey(seed)); return true } catch { return false }
}
/** Q769 slice 3: the lumber piled at the fallen lighthouse (loads) of a world seed: its own key (older builds never read it); 0 when nothing is saved or storage is unavailable. */
export function loadRepairPile(seed: number): number {
  try { return decodeRepairPile(localStorage.getItem(repairPileKey(seed))) } catch { return 0 }
}
export function saveRepairPile(seed: number, pile: number): boolean {
  try { localStorage.setItem(repairPileKey(seed), encodeRepairPile(pile)); return true } catch { return false }
}
/** Forgets the lumber pile of a world seed (New game). */
export function clearRepairPile(seed: number): boolean {
  try { localStorage.removeItem(repairPileKey(seed)); return true } catch { return false }
}
/** Q239: the race records and the race requests taken on (src/sim/raceSave.ts) of a world seed: their own key (older builds never read it); empty when nothing is saved or storage is unavailable. A race in progress is never saved. */
export function loadRaces(seed: number, villages: number): RaceBook {
  try { return decodeRaces(localStorage.getItem(racesKey(seed)), villages) } catch { return emptyRaceBook() }
}
export function saveRaces(seed: number, b: RaceBook): boolean {
  try { localStorage.setItem(racesKey(seed), encodeRaces(b)); return true } catch { return false }
}
/** Forgets the races of a world seed (reset everything, New game). */
export function clearRaces(seed: number): boolean {
  try { localStorage.removeItem(racesKey(seed)); return true } catch { return false }
}
/** Q342: the Mayors' photo requests taken on (src/sim/photoRequestSave.ts) of a world seed: their own key (older builds never read it); empty when nothing is saved or storage is unavailable. */
export function loadPhotoRequests(seed: number): PhotoBook {
  try { return decodePhotoRequests(localStorage.getItem(photoRequestsKey(seed))) } catch { return emptyPhotoBook() }
}
export function savePhotoRequests(seed: number, b: PhotoBook): boolean {
  try { localStorage.setItem(photoRequestsKey(seed), encodePhotoRequests(b)); return true } catch { return false }
}
/** Forgets the photo requests of a world seed (reset everything, New game). */
export function clearPhotoRequests(seed: number): boolean {
  try { localStorage.removeItem(photoRequestsKey(seed)); return true } catch { return false }
}
/** Q802: the trophies found and paid (src/sim/trophySave.ts) of a world seed: their own key (older builds never read it); empty when nothing is saved or storage is unavailable. */
export function loadTrophies(seed: number): TrophyBook {
  try { return decodeTrophies(localStorage.getItem(trophiesKey(seed))) } catch { return emptyTrophyBook() }
}
export function saveTrophies(seed: number, b: TrophyBook): boolean {
  try { localStorage.setItem(trophiesKey(seed), encodeTrophies(b)); return true } catch { return false }
}
export function clearTrophies(seed: number): boolean {
  try { localStorage.removeItem(trophiesKey(seed)); return true } catch { return false }
}
/** Q662: the trade goods (Supplies) aboard for a world seed: their own key (older builds never read it); empty when nothing is saved or storage is unavailable. */
export function loadCargo(seed: number): Cargo {
  try { return decodeCargo(localStorage.getItem(cargoKey(seed))) } catch { return emptyCargo() }
}
export function saveCargo(seed: number, c: Cargo): boolean {
  try { localStorage.setItem(cargoKey(seed), encodeCargo(c)); return true } catch { return false }
}
/** Forgets the cargo of a world seed (New game). */
export function clearCargo(seed: number): boolean {
  try { localStorage.removeItem(cargoKey(seed)); return true } catch { return false }
}
/** Q657: the player's skills of a world seed (src/sim/skills.ts): their own key (older builds never read it); all ones when nothing is saved or storage is unavailable. */
export function loadSkills(seed: number): SkillSet {
  try { return decodeSkills(localStorage.getItem(skillsKey(seed))) } catch { return BASE_SKILLS }
}
export function saveSkills(seed: number, s: SkillSet): boolean {
  try { localStorage.setItem(skillsKey(seed), encodeSkills(s)); return true } catch { return false }
}
/** Forgets the skills of a world seed (New game). */
export function clearSkills(seed: number): boolean {
  try { localStorage.removeItem(skillsKey(seed)); return true } catch { return false }
}
export function clearScatter(seed: number): boolean {
  try { localStorage.removeItem(scatterKey(seed)); return true } catch { return false }
}

/** Q475: the story flags of a world seed (src/sim/story.ts), or undefined when none was saved. */
export function loadStory(seed: number): StoryFlags | undefined {
  try {
    return decodeStory(localStorage.getItem(storyKey(seed)))
  } catch {
    return undefined
  }
}
export function saveStory(seed: number, s: StoryFlags): boolean {
  try {
    localStorage.setItem(storyKey(seed), encodeStory(s))
    return true
  } catch {
    return false
  }
}
/** Forgets the story flags of a world seed (New game: the intro plays again). */
export function clearStory(seed: number): boolean {
  try {
    localStorage.removeItem(storyKey(seed))
    return true
  } catch {
    return false
  }
}

/** Q544: the Almanac's entries of a world seed (src/sim/almanac.ts), or undefined when none was saved. */
export function loadAlmanac(seed: number): AlmanacState | undefined {
  try {
    return decodeAlmanac(localStorage.getItem(almanacKey(seed)))
  } catch {
    return undefined
  }
}
export function saveAlmanac(seed: number, s: AlmanacState): boolean {
  try {
    localStorage.setItem(almanacKey(seed), encodeAlmanac(s))
    return true
  } catch {
    return false
  }
}
/** Forgets the Almanac of a world seed (New game). */
export function clearAlmanac(seed: number): boolean {
  try {
    localStorage.removeItem(almanacKey(seed))
    return true
  } catch {
    return false
  }
}

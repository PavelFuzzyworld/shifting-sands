// Saves and loads the map progress (discovered villages + explored cells) in localStorage, one entry per world seed.
// Every storage call is wrapped: private windows, blocked storage and full quotas just mean nothing is saved or loaded.
import { decodeTraffic, trafficStorageKey, type Traffic } from './sim/traffic.ts'
import type { Route } from './sim/routes.ts'
import { decodeFelled, encodeFelled, felledKey, type Felled } from './sim/trees.ts'
import { decodeProgress, encodeProgress, progressKey, type Progress } from './sim/explored.ts'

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

/** Forgets the saved progress of a world seed (the pause menu's Reset map). Returns false when storage is unavailable. */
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

/** The trade ships' positions in a world seed (Q259, free sailing only). Undefined when nothing usable is saved: nothing, unreadable, another version, another world (the key) or another number of ships. */
export function loadTraffic(seed: number, key: string, routes: readonly Route[]): Traffic | undefined {
  try {
    return decodeTraffic(localStorage.getItem(trafficStorageKey(seed)), key, routes)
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

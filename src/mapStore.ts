// Saves and loads the map progress (discovered villages + explored cells) in localStorage, one entry per world seed.
// Every storage call is wrapped: private windows, blocked storage and full quotas just mean nothing is saved or loaded.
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

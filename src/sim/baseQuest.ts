// Q772 S1: the pirate base's Quests row (Pavel 2026-11-29/30: the player learns of it only by SEEING it; the story ends when it falls): 'Destroy the pirate base' from the first sight until the base is down, the waypoint on its middle, the note naming the village nearest.
// Pure: no engine, no DOM. src/main.ts passes it in QuestWorld.extra.
import { piratesText } from '../content/pirates.ts'
import type { QuestRow } from './quests.ts'

/** The rows (none until the base is seen, none once it is down; none for a seed without a base). `near` = the name of the village nearest (x, z). Id `base:destroy`, kind 'wanted' (a character-style job, listed with the others). */
export function baseQuestRows(spot: { x: number; z: number } | undefined, seen: boolean, down: boolean, near: (x: number, z: number) => string): QuestRow[] {
  if (!spot || !seen || down) return []
  const name = piratesText('questBase')
  return [{ id: 'base:destroy', kind: 'wanted', label: name, note: piratesText('questBaseNote', { village: near(spot.x, spot.z) }), enabled: true, target: { x: spot.x, z: spot.z }, village: name, what: name }]
}

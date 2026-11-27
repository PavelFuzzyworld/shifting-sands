// The Mayor's race rows (Q239; Pavel 2026-11-26): "Race the <name> course" (held: it sets sail at once and arms the race), then the Mayor's request rung for this course: "Request: <medal> on the course" (held = accept; once accepted it is greyed: the Quests tab
// has the job), "I won <medal> on the course" (held = report: the coins). All of them are in VISIT_HOLD (src/sim/visit.ts). Pure: no engine, no DOM; the words are in src/content/races.ts.
import { raceText } from '../content/races.ts'
import { targetsText, type RaceInfo } from './raceRequests.ts'
import type { VillageRowId } from './villageMenu.ts'

export interface RaceChoice { id: VillageRowId; label: string; desc: string; enabled: boolean; note?: string }

/** The Mayor screen's race rows for the village's course (none without a course). */
export function raceChoices(r: RaceInfo | undefined): RaceChoice[] {
  if (!r) return []
  const best = r.best !== undefined ? raceText('rowBest', { medal: r.medal, time: r.best }) : raceText('rowNoBest')
  const out: RaceChoice[] = [{ id: 'race', label: raceText('row', { course: r.course }), desc: `${raceText('rowDesc')} ${best}`, enabled: true, note: targetsText(r.targets) }]
  const q = r.request
  if (!q) return out
  const args = { medal: q.medal, course: r.course, pay: q.pay }
  if (q.state === 'open') out.push({ id: 'raceAsk', label: raceText('askRow', args), desc: raceText('askDesc', args), enabled: true, note: raceText('askNote', args) })
  else if (q.state === 'accepted') out.push({ id: 'raceAsk', label: raceText('askAccepted', args), desc: raceText('askAcceptedDesc', args), enabled: false, note: raceText('askNote', args) })
  else out.push({ id: 'raceReport', label: raceText('reportRow', args), desc: raceText('reportDesc', args), enabled: true, note: raceText('reportNote', args) })
  return out
}

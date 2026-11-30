// The fallen lighthouse's repair job (Q769, Pavel 2026-11-29): the builder (src/sim/characters.ts `builderOf`, Otto) is met on a Mayor's screen, comes aboard and, with the lumber piled at the site (slice 3), raises the tower again.
// Pure: no engine, no DOM; src/main.ts runs it.

/** Q768 HOOK (later: "all villages repaired + all village quests done"): is the repair job open to the player now? Today always: the builder can be asked at once. Every row of the job (the Mayor's, the Quests tab's) reads this, so the gate is one line here. */
export const repairJobOpen = (): boolean => true

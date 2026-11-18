// Debug time freeze (Pavel, 2026-11-13; replaces the debug afterburner). L1 + Cross / ` + B toggles it. While frozen the world clock stops (day clock, traffic, skiffs,
// the ghost's clock, villagers' scripts, the wind / crew / sail animation clock, sand-trail aging); the player's ship, the camera and the time scrub (L1 + Square / Circle) still work.
// Pure state, so the toggle and the dt scaling are testable; src/main.ts owns the one instance and resets it on loadScene.

/** `battle` = a Standoff is on (Q376): the world holds still while the fight is turn-based (the battle has its own clock). `frozen` = the debug toggle; `menu` = the train menu is up (Q312): the world holds still while the ship is locked onto a train and the menu is shown (the village menu keeps the world running: Pavel, 2026-11-15). */
export interface FreezeState { frozen: boolean; menu: boolean; battle: boolean }

export const newFreeze = (): FreezeState => ({ frozen: false, menu: false, battle: false })

/** Flips the state; returns the new value (true = now frozen). */
export function toggleFreeze(s: FreezeState): boolean {
  s.frozen = !s.frozen
  return s.frozen
}

/** The time step the world gets this tick: 0 while frozen (the debug toggle, the train menu or a Standoff). */
export const worldDt = (s: FreezeState, dt: number): number => (s.frozen || s.menu || s.battle ? 0 : dt)

/** The toast for a toggle. */
export const freezeToast = (frozen: boolean): string => (frozen ? 'Time frozen' : 'Time running')

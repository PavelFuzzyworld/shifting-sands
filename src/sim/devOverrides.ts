// Q586 seam: the developer overrides. Q593 will make this the one shared dev-override API (and Q592 the menus' use of it, e.g. "hold L1 to see every choice"). PURE. Until then every build passes NO_DEV (src/main.ts `devNow`).
export interface DevOverrides {
  /** The player's fight actions ignore their reload / cooldown (fire the same action again and again). */
  fightCooldowns: boolean
  /** Q591 / Q592: the menus show their hidden rows (an unaffordable ship tier, the current one) and let greyed `devOk` rows be taken, marked "dev" (src/sim/menuList.ts `shownRows`). */
  menuAll?: boolean
  /** Q790 debug attack toggle (L1 + L2 / ` + K): the player's ship is indestructible (fight shots at it miss, no fire; storms, the Fury and the rift swallow leave its hull alone) and every player shot hits (100 %) and wipes the aimed part out in one hit (hull / walls to 0, every sail, every gun, the crew; Pavel 2026-11-30). Local runs only. */
  attack?: boolean
}
export const NO_DEV: Readonly<DevOverrides> = Object.freeze({ fightCooldowns: false, menuAll: false })

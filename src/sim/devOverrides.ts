// Q586 seam: the developer overrides. Q593 will make this the one shared dev-override API (and Q592 the menus' use of it, e.g. "hold L1 to see every choice"). PURE. Until then every build passes NO_DEV (src/main.ts `devNow`).
export interface DevOverrides {
  /** The player's fight actions ignore their reload / cooldown (fire the same action again and again). */
  fightCooldowns: boolean
}
export const NO_DEV: Readonly<DevOverrides> = Object.freeze({ fightCooldowns: false })

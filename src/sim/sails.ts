// How the sails and flags sit relative to the wind (pure maths; src/render/shipView.ts applies it to the model).
// `ahead` and `side` are the wind's direction (where it blows TOWARD) in the ship's frame: `ahead` = component along the
// bow (+ = blowing toward the bow), `side` = component toward starboard (+ = blowing toward the right).

/** Most a square sail's yards are braced round from square (rad): about 60 degrees, as real ships could do. */
export const MAX_BRACE = 1.05

/**
 * How far the sails are turned about their masts, toward the side the wind blows to (rad, + = starboard).
 * A flat sail pushes along its normal, which is best halfway between the wind's direction and the keel, so the
 * yards are braced half the angle the wind makes with the bow, up to MAX_BRACE. Dead astern wind: square (0).
 */
export function sailBrace(ahead: number, side: number): number {
  return Math.max(-MAX_BRACE, Math.min(MAX_BRACE, 0.5 * Math.atan2(side, ahead)))
}

/**
 * The angle (rad, about the vertical, in the model's frame where the bow is +Z and starboard is -X) that turns a flag
 * which streams toward the stern (-Z) so that it streams the way the wind blows.
 */
export function flagAngle(ahead: number, side: number): number {
  return Math.atan2(side, -ahead)
}

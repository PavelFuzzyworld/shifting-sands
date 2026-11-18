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

// --- Fore-and-aft sails (Q416, Pavel 2026-11-18: "swing plus flutter, and on all sail boats, including villages'"): the sail boats' (water/boat-sail-a) sails
// swing round the mast (the main) and the forestay (the jib) to the side the wind blows to, and flap when the boat points into the wind or lies still.

/** Most a boom swings out from the centre line (rad): about 80 degrees, running before the wind. */
export const MAX_BOOM = 1.4
/** Within this angle of the wind's eye (rad) a fore-and-aft sail cannot fill: it lies along the centre line and flaps. */
export const BOOM_IRONS = 0.6

/**
 * Where a fore-and-aft sail sets (rad about the vertical, + = its back end out to starboard) for the wind in the boat's frame (`ahead`, `side` as above), and whether
 * it is in irons (flapping). A sail sets about half the angle between the bow and where the wind comes FROM: close hauled near the centre line, a beam wind about 45
 * degrees out, running far out (MAX_BOOM). It goes out on the side the wind blows to; with the wind nearly dead astern it keeps the side it had (`prev`): no flip-flop.
 */
export function boomAngle(ahead: number, side: number, prev = 0): { angle: number; irons: boolean } {
  const w = Math.hypot(ahead, side)
  if (w < 1e-6) return { angle: prev, irons: false }
  const off = Math.atan2(Math.abs(side), -ahead) // 0 = the wind comes from dead ahead, PI = from dead astern
  if (off < BOOM_IRONS) return { angle: 0, irons: true }
  const sign = Math.abs(side) > 0.1 * w ? Math.sign(side) : prev < 0 ? -1 : 1
  return { angle: sign * Math.min(MAX_BOOM, 0.5 * off), irons: false }
}

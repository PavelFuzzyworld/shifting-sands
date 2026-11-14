// Mouse-drag camera orbit (desktop). PURE: main.ts reads the engine's mouse delta and hands it here; the result goes to cam.turn(yaw, pitch) like the
// touch drag does (same directions: drag right = camera swings left round the ship, so the world follows the hand; `invertY` is the same setting as the right stick's).

/** Largest turn (rad) one tick may make: a mouse jump (alt-tab, a pointer-lock glitch) must not spin the camera. */
export const MOUSE_LOOK_MAX_STEP = 0.5

const clamp = (v: number, m: number): number => Math.max(-m, Math.min(m, v))

/** Screen-pixel drag (x right, y down) -> the camera's yaw and pitch change in radians, `sens` radians per pixel. Zero or non-finite input gives zero. */
export function mouseLookTurn(dx: number, dy: number, sens: number, invertY: boolean): { yaw: number; pitch: number } {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(sens)) return { yaw: 0, pitch: 0 }
  return {
    yaw: clamp(-dx * sens, MOUSE_LOOK_MAX_STEP) + 0,
    pitch: clamp((invertY ? 1 : -1) * -dy * sens, MOUSE_LOOK_MAX_STEP) + 0,
  }
}

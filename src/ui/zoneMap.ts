// The targeting panel's mini map (Q497, Pavel 2026-11-20): a small top-down diagram on a parchment card, HEADING-UP (your ship fixed in the middle pointing up, the world turns round it: the zones then always read the same way): your ship, your two fire zones in gold
// (the wedges ahead and astern are empty), the range ring, the pirate as a marker with its heading and ITS zones in dim red (where to sit to be out of its guns). All from the one source, src/sim/fightGeometry.ts `cannonZone`. Drawn on the 2D canvas.
import { mainContext } from 'littlejsengine'
import { cannonZone } from '../sim/fightGeometry.ts'
import type { Pose2 } from '../sim/fightGeometry.ts'
import type { Rect } from '../sim/uiKit.ts'
import { drawParchment } from './kit.ts'

/** One fan on the card: the apex at (cx, cy) px, radius px, pointing `heading` rad clockwise from up (card space), with the cannons' limits: a wedge on each side of the ship. */
function fan(c: CanvasRenderingContext2D, cx: number, cy: number, radius: number, heading: number, fill: string, edge: string, allRound = false): void {
  const Z = cannonZone(), lo = Z.minOffBow, hi = Math.PI - Z.minOffStern
  c.fillStyle = fill; c.strokeStyle = edge; c.lineWidth = 1.5
  if (allRound) { c.beginPath(); c.arc(cx, cy, radius, 0, Math.PI * 2); c.fill(); c.stroke(); return } // (Q772 S3b: the pirate base: the whole disc)
  for (const side of [1, -1]) {
    // canvas angles run clockwise from +x: a bearing b (clockwise from up) is the canvas angle b - PI/2
    const a0 = heading + side * lo - Math.PI / 2, a1 = heading + side * hi - Math.PI / 2
    c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, radius, Math.min(a0, a1), Math.max(a0, a1)); c.closePath(); c.fill(); c.stroke()
  }
}

/**
 * Draws the card in `r`: `me` = the player's pose (x, z, heading), `foe` = the pirate's. The scale fits the range ring and the pirate's marker if it lies beyond (clamped to the card's edge). Heading-up.
 */
export function drawZoneMap(r: Rect, k: number, me: Pose2, foe: Pose2 | undefined, foeAllRound = false): void {
  drawParchment(r, k, true)
  const c = mainContext, Z = cannonZone(), pad = 12 * k, rad = Math.min(r.w, r.h) / 2 - pad, cx = r.x + r.w / 2, cy = r.y + r.h / 2
  const scale = rad / (Z.range * 1.12) // px per metre
  c.save()
  c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.clip()
  c.fillStyle = 'rgba(77,46,20,0.08)'; c.fillRect(r.x, r.y, r.w, r.h)
  // the range ring and the heading-up cross
  c.strokeStyle = 'rgba(77,46,20,0.55)'; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, Z.range * scale, 0, Math.PI * 2); c.stroke()
  c.strokeStyle = 'rgba(77,46,20,0.2)'; c.beginPath(); c.moveTo(cx - rad, cy); c.lineTo(cx + rad, cy); c.moveTo(cx, cy - rad); c.lineTo(cx, cy + rad); c.stroke()
  // the foe's zones (dim red) and yours (gold)
  let fxp = 0, fyp = 0, rel = 0
  if (foe) {
    const dx = foe.x - me.x, dz = foe.z - me.z, fwx = -Math.sin(me.heading), fwz = -Math.cos(me.heading), rgx = Math.cos(me.heading), rgz = -Math.sin(me.heading)
    fxp = cx + (dx * rgx + dz * rgz) * scale; fyp = cy - (dx * fwx + dz * fwz) * scale
    rel = me.heading - foe.heading // (a heading turns counter-clockwise on the map; relative to ours, clockwise from up)
    fan(c, fxp, fyp, Z.range * scale, rel, 'rgba(190,50,40,0.22)', 'rgba(150,40,30,0.55)', foeAllRound)
  }
  fan(c, cx, cy, Z.range * scale, 0, 'rgba(240,180,40,0.38)', 'rgba(170,110,10,0.8)')
  // your ship (a triangle pointing up) and the pirate (a dot with a heading tick; kept on the card when far)
  c.fillStyle = 'rgba(120,70,0,1)'; c.beginPath(); c.moveTo(cx, cy - 7 * k); c.lineTo(cx + 4.5 * k, cy + 5 * k); c.lineTo(cx - 4.5 * k, cy + 5 * k); c.closePath(); c.fill()
  if (foe) {
    const d = Math.hypot(fxp - cx, fyp - cy), q = d > rad - 6 * k ? (rad - 6 * k) / d : 1, px = cx + (fxp - cx) * q, py = cy + (fyp - cy) * q
    c.fillStyle = 'rgba(170,30,25,1)'; c.beginPath(); c.arc(px, py, 4.5 * k, 0, Math.PI * 2); c.fill()
    c.strokeStyle = 'rgba(170,30,25,1)'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.sin(rel) * 10 * k, py - Math.cos(rel) * 10 * k); c.stroke()
  }
  c.restore()
}

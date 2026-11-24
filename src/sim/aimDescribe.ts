// Q497 (Pavel 2026-11-20): the targeting panel's DESCRIPTION of the chosen action: what will happen, with the numbers of the moment ("Mends 2 hull (9 to 11)", "For 6 s every shot at you has 15 points less chance to hit").
// PURE (no engine, no DOM): src/ui/aim.ts draws the text under the strip (desktop) or at the top of the view (touch). The words are in src/content/battle.ts DESCRIBE_TEXT.
import { describeText } from '../content/battle.ts'
import type { Part } from './battle.ts'
import { aimChance, coolOf, foesOf, reloadOf, shipOf } from './fight.ts'
import { gunsTotal, hailChance } from './fightRules.ts'
import type { AimCtx, AimUi } from './aimUi.ts'
import { TUNING } from './tuning.ts'
import { ammoDef } from './weapons.ts'
import { yieldCoins, yieldShareOf } from './purse.ts'
import { fighterHailBonus } from './skills.ts'

const B = () => TUNING.battle
/** Seconds as the panel shows them (whole, or one decimal under 10). */
const secs = (s: number): string => (s < 10 ? String(Math.round(s * 10) / 10) : String(Math.round(s)))

/** The description of the chosen entry (`ui.entry`) for the acting ship, `partName` turns a part into its label word. Empty when there is no acting ship. */
export function describeEntry(ctx: AimCtx, ui: AimUi, partName: (p: Part) => string): string {
  const f = ctx.f, me = shipOf(f, ui.actor)
  if (!me) return ''
  const K = B()
  switch (ui.entry === 'defence' ? ui.defence : ui.entry === 'interact' ? ui.interact : ui.entry) { // (Q637: a Defence / Interact row describes its chosen choice)
    case 'cannons': {
      const t = shipOf(f, ui.target.ship), part = ui.target.part, A = ammoDef(ui.ammo)
      const pct = aimChance(f, me.id, ui.target.ship, part, ui.ammo, ctx.poses)
      const lines = [pct !== undefined ? describeText('shotChance', { pct, part: partName(part).toLowerCase() }) : describeText('shotNoChance', { part: partName(part).toLowerCase() })]
      if (t) {
        const s = t.stats
        if (part === 'hull') lines.push(describeText(A.crits ? 'shotHullCrit' : 'shotHull', { d: A.hullDamage, c: K.critDamage, from: s.hull, to: Math.max(0, s.hull - A.hullDamage) }))
        else if (part === 'sails') lines.push(describeText('shotSails', { d: A.sailDamage, hp: K.sailHp }))
        else if (part === 'gun') { const g = gunsTotal(s); lines.push(describeText('shotGun', { from: g, to: Math.max(0, g - 1) })) }
        else lines.push(describeText('shotCrew', { from: s.crew, to: Math.max(0, s.crew - 1), m: K.crewLostMorale }))
      }
      lines.push(describeText('shotReload', { s: secs(reloadOf(me, ui.ammo)) }))
      return lines.join(' ')
    }
    case 'brace': {
      const foe = foesOf(f, me.id)[0], now = foe ? aimChance(f, foe.id, me.id, 'hull', 'round', ctx.poses) : undefined
      const v = { s: secs(K.braceFor), cut: K.braceCut, cool: secs(coolOf(me, 'brace')) }
      if (now === undefined || me.stats.braced) return describeText('brace', v)
      return describeText('braceNow', { ...v, now, ex: Math.max(K.hitMin, now - K.braceCut) })
    }
    case 'patch': {
      const s = me.stats, n = Math.min(K.patchHull, s.hullMax - s.hull)
      return n <= 0 ? describeText('patchFull') : describeText('patch', { n, from: s.hull, to: s.hull + n, cool: secs(coolOf(me, 'patch')) })
    }
    case 'hail': {
      const t = shipOf(f, ui.target.ship)
      return describeText('hail', { pct: t ? hailChance(t.stats, t.who !== 'player', fighterHailBonus(me.skills.fighter)) : 0, cool: secs(coolOf(me, 'hail')) })
    }
    case 'leave': return describeText(ctx.fightOn === false ? 'leaveBefore' : 'leave')
    case 'yield': { return describeText('yield', { pct: Math.round(yieldShareOf(me.skills.fighter) * 100), n: yieldCoins(ctx.coins ?? 0, me.skills.fighter) }) }
  }
}

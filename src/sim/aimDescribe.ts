// Q497 (Pavel 2026-11-20): the targeting panel's DESCRIPTION of the chosen action: what will happen, with the numbers of the moment ("Mends 2 hull (9 to 11)", "For 6 s every shot at you has 15 points less chance to hit").
// PURE (no engine, no DOM): src/ui/aim.ts draws the text under the strip (desktop) or at the top of the view (touch). The words are in src/content/battle.ts DESCRIBE_TEXT.
import { battleText, describeText } from '../content/battle.ts'
import type { Part } from './battle.ts'
import { aimChance, coolOf, fightSecs, foesOf, reloadOf, shipOf, skillMuls } from './fight.ts'
import { gunsTotal, hailChance } from './fightRules.ts'
import type { AimCtx, AimUi } from './aimUi.ts'
import { TUNING } from './tuning.ts'
import { ammoDef } from './weapons.ts'
import { yieldCoins, yieldShareOf } from './purse.ts'
import { fighterHailBonus, fighterHitBonus } from './skills.ts'
import { mentionText } from '../content/skills.ts'
import type { FightShip } from './fight.ts'
import { isBaseShipId } from './namedIds.ts'

const B = () => TUNING.battle
/** Seconds as the panel shows them (whole, or one decimal under 10). */
const secs = (s: number): string => fightSecs(s) // (Q797, Pavel 2026-11-29: battle seconds with one decimal; the same rounding as the countdowns, so 'Then 13.4 s to reload' starts at 13.4)

/** Q747 slice 3 (Pavel 2026-11-28: "if a attribute helps with aiming, mention that in the battle section"): a short sentence saying a skill shaped the number just given, only for the player's ship and only above level 1; the person is named only when the fight's own level is the crew's now (a saved fight keeps its own). Every number is the one the rules use. */
function skillLine(ctx: AimCtx, me: FightShip, k: 'pilot' | 'fighter' | 'engineer', id: 'fightHit' | 'fightReload' | 'fightCool' | 'fightHail' | 'fightYield' | 'fightLeave', changes = true): string {
  const v = me.skills[k]
  if (!changes || me.who !== 'player' || v <= TUNING.skills.min) return '' // (`changes` false: the bonus moved nothing in the number shown, out of range or clamped, so it is not named)
  const m = skillMuls(me.skills), pct = (x: number): number => Math.round(x * 1000) / 10, from = ctx.skillFrom?.[k], who = from && from.v === v && from.who ? mentionText('whoOne', { name: from.who }) : ''
  const n = id === 'fightHit' ? fighterHitBonus(v) : id === 'fightHail' ? fighterHailBonus(v) : id === 'fightYield' ? pct(yieldShareOf(TUNING.skills.min) - yieldShareOf(v)) : 0
  const p = id === 'fightReload' ? pct(1 - m.reload) : id === 'fightCool' ? pct(1 - m.cool) : id === 'fightLeave' ? pct(m.speed - 1) : 0
  return ' ' + mentionText(id, { v, who, n, pct: p || n })
}

/** The description of the chosen entry (`ui.entry`) for the acting ship, `partName` turns a part into its label word. Empty when there is no acting ship. */
export function describeEntry(ctx: AimCtx, ui: AimUi, partName: (p: Part) => string): string {
  const f = ctx.f, me = shipOf(f, ui.actor)
  if (!me) return ''
  const K = B()
  switch (ui.entry === 'defence' ? ui.defence : ui.entry === 'interact' ? ui.interact : ui.entry) { // (Q637: a Defence / Interact row describes its chosen choice)
    case 'cannons': {
      const t = shipOf(f, ui.target.ship), part = ui.target.part, A = ammoDef(ui.ammo)
      if (t?.immune) return battleText('reasonUnbreakable') // (Q772 S3b: the pirate base's walls cannot be broken yet: the reason, in full, instead of the shot's numbers)
      const pct = aimChance(f, me.id, ui.target.ship, part, ui.ammo, ctx.poses, { dev: ctx.dev })
      const lines = [pct !== undefined ? describeText('shotChance', { pct, part: partName(part).toLowerCase() }) : describeText('shotNoChance', { part: partName(part).toLowerCase() })]
      if (t) {
        const s = t.stats
        if (part === 'hull') lines.push(describeText(isBaseShipId(t.id) ? (A.crits ? 'shotWallsCrit' : 'shotWalls') : A.crits ? 'shotHullCrit' : 'shotHull', { d: A.hullDamage, c: K.critDamage, from: s.hull, to: Math.max(0, s.hull - A.hullDamage) }))
        else if (part === 'sails') lines.push(describeText('shotSails', { d: A.sailDamage, hp: K.sailHp }))
        else if (part === 'gun') { const g = gunsTotal(s); lines.push(describeText('shotGun', { from: g, to: Math.max(0, g - 1) })) }
        else lines.push(describeText('shotCrew', { from: s.crew, to: Math.max(0, s.crew - 1), m: K.crewLostMorale }))
      }
      lines.push(describeText('shotReload', { s: secs(reloadOf(me, ui.ammo)) }))
      return lines.join(' ') + skillLine(ctx, me, 'fighter', 'fightHit', pct !== undefined && pct !== aimChance({ ...f, ships: f.ships.map((x) => (x === me ? { ...me, skills: { ...me.skills, fighter: TUNING.skills.min } } : x)) }, me.id, ui.target.ship, part, ui.ammo, ctx.poses, { dev: ctx.dev })) + skillLine(ctx, me, 'fighter', 'fightReload')
    }
    case 'brace': {
      const foe = foesOf(f, me.id)[0], now = foe ? aimChance(f, foe.id, me.id, 'hull', 'round', ctx.poses, { dev: ctx.dev }) : undefined
      const v = { s: secs(K.braceFor), cut: K.braceCut, cool: secs(coolOf(me, 'brace')) }
      if (now === undefined || me.stats.braced) return describeText('brace', v) + skillLine(ctx, me, 'engineer', 'fightCool')
      return describeText('braceNow', { ...v, now, ex: Math.max(K.hitMin, now - K.braceCut) }) + skillLine(ctx, me, 'engineer', 'fightCool')
    }
    case 'patch': {
      const s = me.stats, n = Math.min(K.patchHull, s.hullMax - s.hull)
      return n <= 0 ? describeText('patchFull') : describeText('patch', { n, from: s.hull, to: s.hull + n, cool: secs(coolOf(me, 'patch')) }) + skillLine(ctx, me, 'engineer', 'fightCool')
    }
    case 'hail': {
      const t = shipOf(f, ui.target.ship)
      const pirate = t ? t.who !== 'player' : false, shown = t ? hailChance(t.stats, pirate, fighterHailBonus(me.skills.fighter)) : 0
      return describeText('hail', { pct: shown, cool: secs(coolOf(me, 'hail')) }) + skillLine(ctx, me, 'fighter', 'fightHail', !!t && shown !== hailChance(t.stats, pirate, 0)) + skillLine(ctx, me, 'engineer', 'fightCool')
    }
    case 'leave': return describeText(ctx.fightOn === false ? 'leaveBefore' : 'leave') + skillLine(ctx, me, 'pilot', 'fightLeave')
    case 'yield': { return describeText('yield', { pct: Math.round(yieldShareOf(me.skills.fighter) * 100), n: yieldCoins(ctx.coins ?? 0, me.skills.fighter) }) + skillLine(ctx, me, 'fighter', 'fightYield') }
  }
}

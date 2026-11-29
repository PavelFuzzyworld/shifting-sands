// THE WORDS ARE IN src/content/text/en/sailTips.yaml (Q776): the first-sail tips, a message box the first time the player sets sail (src/sim/talks.ts sailTipsTalk).
// `{controls}`, `{logbook}`, `{map}` are the buttons on the player's device (a pad: the button's picture; keys: the key; touch: the button's name),
// filled by `sailTipsButtons` in src/sim/talks.ts.
import EN from './text/en.gen.ts'
export type SailTipsTextId = 'intro' | 'controls' | 'logbook' | 'skills' | 'skillsDone' | 'map' | 'pirates' | 'reply' | 'touchControls' | 'touchLogbook' | 'touchMap' | 'padMapPs' | 'keyControls' | 'keyLogbook' | 'keyMap'

export const SAIL_TIPS_TEXT: Record<SailTipsTextId, string> = EN.sailTips
export const sailTipsText = (id: SailTipsTextId, v: { controls?: string; logbook?: string; map?: string; points?: number } = {}): string =>
  SAIL_TIPS_TEXT[id].replaceAll('{controls}', v.controls ?? '').replaceAll('{logbook}', v.logbook ?? '').replaceAll('{map}', v.map ?? '').replaceAll('{points}', String(v.points ?? 0))

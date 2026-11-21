// PLACEHOLDER TEXT (Q304, Q545): the first-sail tips, a message box the first time the player sets sail (src/sim/talks.ts sailTipsTalk). Pavel rewrites ALL of this before launch;
// keep the ids, change the words. `{controls}`, `{logbook}`, `{map}` are the buttons on the player's device (a pad: the button's picture; keys: the key; touch: the button's name),
// filled by `sailTipsButtons` in src/sim/talks.ts.
export type SailTipsTextId = 'intro' | 'controls' | 'logbook' | 'map' | 'pirates' | 'reply' | 'touchControls' | 'touchLogbook' | 'touchMap' | 'padMapPs' | 'keyControls' | 'keyLogbook' | 'keyMap'

export const SAIL_TIPS_TEXT: Record<SailTipsTextId, string> = {
  intro: 'Your sailboat is ready. A few tips before you set off.',
  controls: '{controls} shows or hides the controls.',
  logbook: '{logbook} opens the Logbook: your quests, the log, your hold and your crew.',
  map: '{map} opens the world map.',
  pirates: 'Pirates leave small sailboats like this one alone. A ship with cannons is another matter.',
  reply: 'Set sail',
  // touch: the buttons' names
  touchControls: 'The ? button',
  touchLogbook: 'The Book button',
  touchMap: 'The Map button',
  // a PlayStation pad: the map is the touchpad press (Share works too)
  padMapPs: 'The touchpad',
  // the keyboard: the keys
  keyControls: 'The ` key',
  keyLogbook: 'Q',
  keyMap: 'M',
}
export const sailTipsText = (id: SailTipsTextId, v: { controls?: string; logbook?: string; map?: string } = {}): string =>
  SAIL_TIPS_TEXT[id].replace('{controls}', v.controls ?? '').replace('{logbook}', v.logbook ?? '').replace('{map}', v.map ?? '')

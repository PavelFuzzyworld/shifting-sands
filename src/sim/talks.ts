// The conversations the game has (Q469 / Q470): each builds a Talk (src/sim/conversation.ts) from the words in src/content/talk.ts. PURE. Later phases add the intro, the reward
// conversations, the Mayor's news and the shout here; they all reuse the same engine.
import { characterText } from '../content/characters.ts'
import { talkText } from '../content/talk.ts'
import { VILLAGE_TEXT, villageText } from '../content/village.ts'
import { sailTipsText } from '../content/sailTips.ts'
import { padGlyphChar } from './inlineGlyphs.ts'
import { TUNING } from './tuning.ts'
import type { Talk } from './conversation.ts'

/** The welcome after docking (every docking, once the docking scene is over): the mayor says three lines on the first visit to a village, one after that; the player's one reply ends the talk. */
export function welcomeTalk(vi: number, village: string, firstVisit: boolean): Talk {
  const lines = firstVisit ? [talkText('welcomeFirst1', { village }), talkText('welcomeFirst2', { village }), talkText('welcomeFirst3', { village })] : [talkText('welcomeAgain', { village })]
  return { start: 'welcome', nodes: { welcome: { id: 'welcome', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'thanks', label: talkText('welcomeReply') }] } } }
}

const one = (id: string, vi: number, lines: readonly string[], reply: string): Talk => ({ start: id, nodes: { [id]: { id, speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'ok', label: reply }] } } })

/** "A", "A and B", "A, B and C". */
const joinNames = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? '') : VILLAGE_TEXT.namesJoin.replaceAll('{list}', names.slice(0, -1).join(', ')).replaceAll('{last}', names[names.length - 1]!))
/** Q550 (Pavel 2026-11-21): the MESSAGE (like Q549's) when travellers from other villages step off at `village`: they will find their own way home. No coins. */
export function stepOffMessageTalk(vi: number, village: string, names: readonly string[]): Talk {
  return { start: 'stepOff', nodes: { stepOff: { id: 'stepOff', speaker: { role: 'mayor', vi }, lines: [villageText(names.length <= 1 ? 'stepOff' : 'stepOffMany', { who: joinNames(names), village })], choices: [{ id: 'ok', label: villageText('homeBackReply') }], message: true } } }
}
/** Q549: the MESSAGE (no speaker window) that pops up first when the ship docks at a village with its people aboard: who is back home, the coins earned (`coins`, the text with the coin icon), one more line when the village is whole again. `names` = the travellers' names (one or more). */
export function homeMessageTalk(vi: number, village: string, names: readonly string[], coins: string, restored: boolean): Talk {
  const who = joinNames(names)
  const lines = [villageText(names.length <= 1 ? 'homeBack' : 'homeBackMany', { who, village, n: coins }), ...(restored ? [villageText('homeBackWhole', { village })] : [])]
  return { start: 'homeBack', nodes: { homeBack: { id: 'homeBack', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'ok', label: villageText('homeBackReply') }], message: true } } }
}
/** Q621: the MESSAGE when the player docks at a village where somebody rescued earlier got home on their own: the same reward as a delivery (`coins`, the text with the coin icon). */
export function ownHomeMessageTalk(vi: number, village: string, names: readonly string[], coins: string): Talk {
  return { start: 'ownHome', nodes: { ownHome: { id: 'ownHome', speaker: { role: 'mayor', vi }, lines: [villageText(names.length <= 1 ? 'ownHome' : 'ownHomeMany', { who: joinNames(names), village, n: coins })], choices: [{ id: 'ok', label: villageText('homeBackReply') }], message: true } } }
}
/** Q472: the thanks after the asked-for timber was handed over (the dock was built) and the coins paid. */
export function timberRewardTalk(vi: number, village: string, coins: string): Talk {
  return one('timberReward', vi, [villageText('timberThanks', { village }), villageText('timberReward', { village, n: coins })], villageText('timberReply'))
}
/** Q472: the Mayor's answer when the player asks for timber for a new dock. */
export function askTalk(vi: number, village: string, shout: boolean): Talk {
  return one('ask', vi, [villageText(shout ? 'askAccepted' : 'askAcceptedMore', { village })], villageText('askReply'))
}
/** Q472: News of the village: the mayor reads out today's status lines (`lines`, src/sim/villageMenu.ts statusLines). */
export function newsTalk(vi: number, village: string, lines: readonly string[]): Talk {
  return one('news', vi, [villageText('newsIntro', { village }), ...lines], villageText('newsReply'))
}

/** Q475 / Q773: the mayor's intro conversation of a new game, after the opening scene (the storms have just trashed the village): a mission briefing, no amnesia: the storms came from the south-west, go and find out what happened and help the world heal; the sailboat is yours. Ends with the `introDone` act when the reply is chosen. */
export function introTalk(vi: number, village: string): Talk {
  const lines = [talkText('introLine1', { village }), talkText('introLine2', { village }), talkText('introLine3', { village }), talkText('introLine4', { village })]
  return { start: 'intro', nodes: { intro: { id: 'intro', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'intro', label: talkText('introReply'), act: 'introDone' }] } } }
}

/** Q591 slice 8: a DEV test conversation with several replies (the 'talk-choices' scene): three replies (one greyed, the refusal), one goes to a second node with two replies (one goes back). */
export function choicesTestTalk(vi: number): Talk {
  const speaker = { role: 'mayor' as const, vi }
  return { start: 'ask', nodes: {
    ask: { id: 'ask', speaker, lines: [talkText('testAsk')], choices: [{ id: 'more', label: talkText('testMoreReply'), to: 'more' }, { id: 'pay', label: talkText('testPay'), enabled: false, note: talkText('testPayNote'), hold: true }, { id: 'bye', label: talkText('testBye') }] },
    more: { id: 'more', speaker, lines: [talkText('testMore')], choices: [{ id: 'again', label: talkText('testAgain'), to: 'ask' }, { id: 'bye', label: talkText('testBye') }] },
  } }
}

/** Q545: the buttons the first-sail tips name, on the player's device: a pad = the button pictures (inline glyphs; a PlayStation pad's map is the touchpad, named), keys = the key in quotes, touch = the button's name. */
export function sailTipsButtons(device: { pad?: 'playstation' | 'xbox' | 'nintendo'; touch?: boolean }): { controls: string; logbook: string; map: string } {
  if (device.touch) return { controls: sailTipsText('touchControls'), logbook: sailTipsText('touchLogbook'), map: sailTipsText('touchMap') }
  if (device.pad) return { controls: padGlyphChar('l1'), logbook: padGlyphChar('r1'), map: device.pad === 'playstation' ? sailTipsText('padMapPs') : padGlyphChar('share') }
  return { controls: sailTipsText('keyControls'), logbook: sailTipsText('keyLogbook'), map: sailTipsText('keyMap') }
}
/** Q545 (Pavel 2026-11-21): the first-sail tips, a MESSAGE box shown once, the first time the player sets sail: the controls, the Logbook, the map, pirates and small sailboats. Its reply sets sail (act 'sailTips'). */
export function sailTipsTalk(vi: number, buttons: { controls: string; logbook: string; map: string }, pointsLeft: number = TUNING.skills.playerPoints): Talk {
  const lines = [sailTipsText('intro'), sailTipsText('controls', buttons), sailTipsText('logbook', buttons), pointsLeft > 0 ? sailTipsText('skills', { points: pointsLeft }) : sailTipsText('skillsDone'), sailTipsText('map', buttons), sailTipsText('pirates')] // (Q657: the skills line follows the Logbook's)
  return { start: 'sailTips', nodes: { sailTips: { id: 'sailTips', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'sail', label: sailTipsText('reply'), act: 'sailTips' }], message: true } } }
}

/** Q660 S2: Harold (the shopkeeper of the village nearest home, src/sim/characters.ts) asks for a photo of Chubs and hands the player his camera; `button` = what opens the spyglass on this device. The camera is already the player's when this plays. */
export function haroldAskTalk(vi: number, button: string): Talk {
  const lines = [characterText('haroldAsk1'), characterText('haroldAsk2', { button }), characterText('haroldAsk3')]
  return { start: 'haroldAsk', nodes: { haroldAsk: { id: 'haroldAsk', speaker: { role: 'shopkeeper', vi }, lines, choices: [{ id: 'ok', label: characterText('haroldAskReply') }] } } }
}
/** Q715: Harold tells Edith's story (her place goes on the map; `pay` = what he offers). */
export function haroldEdithTalk(vi: number, pay: number): Talk {
  const lines = [characterText('haroldEdith1'), characterText('haroldEdith2'), characterText('haroldEdith3', { n: pay })]
  return { start: 'haroldEdith', nodes: { haroldEdith: { id: 'haroldEdith', speaker: { role: 'shopkeeper', vi }, lines, choices: [{ id: 'ok', label: characterText('haroldEdithReply') }] } } }
}
/** Q715: Harold sees the photo of Edith and pays (`coins` = what the player kept). */
export function haroldEdithThanksTalk(vi: number, coins: number): Talk {
  const lines = [characterText('haroldEdithThanks1'), characterText('haroldEdithThanks2', { n: coins })]
  return { start: 'haroldEdithThanks', nodes: { haroldEdithThanks: { id: 'haroldEdithThanks', speaker: { role: 'shopkeeper', vi }, lines, choices: [{ id: 'ok', label: characterText('haroldEdithThanksReply') }] } } }
}
/** Q660 S2: Harold sees the photo of Chubs and pays (`coins` = what the player kept). */
export function haroldThanksTalk(vi: number, coins: number): Talk {
  const lines = [characterText('haroldThanks1'), characterText('haroldThanks2', { n: coins })]
  return { start: 'haroldThanks', nodes: { haroldThanks: { id: 'haroldThanks', speaker: { role: 'shopkeeper', vi }, lines, choices: [{ id: 'ok', label: characterText('haroldThanksReply') }] } } }
}
/** Q770: the retired lighthouse keeper (src/sim/characters.ts, `name` = Walter) hears about the Night Watch and climbs aboard (a MESSAGE, like the builder's: no portrait of his own). */
export function operatorAskTalk(vi: number, name: string): Talk {
  const lines = [characterText('operatorAsk1', { name }), characterText('operatorAsk2', { name }), characterText('operatorAsk3', { name })]
  return { start: 'operatorAsk', nodes: { operatorAsk: { id: 'operatorAsk', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'ok', label: characterText('operatorAskReply') }], message: true } } }
}
/** Q769: the builder (src/sim/characters.ts, `name` = Otto) hears about the fallen lighthouse and climbs aboard; `n` = the loads of lumber he needs at the site. A MESSAGE (he has no portrait of his own yet: the lines name him). */
export function builderAskTalk(vi: number, name: string, n: number): Talk {
  const lines = [characterText('builderAsk1', { name }), characterText('builderAsk2', { name, n }), characterText('builderAsk3', { name })]
  return { start: 'builderAsk', nodes: { builderAsk: { id: 'builderAsk', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'ok', label: characterText('builderAskReply') }], message: true } } }
}

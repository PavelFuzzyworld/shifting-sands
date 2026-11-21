// The conversations the game has (Q469 / Q470): each builds a Talk (src/sim/conversation.ts) from the words in src/content/talk.ts. PURE. Later phases add the intro, the reward
// conversations, the Mayor's news and the shout here; they all reuse the same engine.
import { talkText } from '../content/talk.ts'
import { villageText } from '../content/village.ts'
import type { Talk } from './conversation.ts'

/** The welcome after docking (every docking, once the docking scene is over): the mayor says three lines on the first visit to a village, one after that; the player's one reply ends the talk. */
export function welcomeTalk(vi: number, village: string, firstVisit: boolean): Talk {
  const lines = firstVisit ? [talkText('welcomeFirst1', { village }), talkText('welcomeFirst2', { village }), talkText('welcomeFirst3', { village })] : [talkText('welcomeAgain', { village })]
  return { start: 'welcome', nodes: { welcome: { id: 'welcome', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'thanks', label: talkText('welcomeReply') }] } } }
}

const one = (id: string, vi: number, lines: readonly string[], reply: string): Talk => ({ start: id, nodes: { [id]: { id, speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'ok', label: reply }] } } })

/** Q472: the mayor's reward after travellers were brought home: thanks and the coins actually earned (`coins` is the text with the coin icon, e.g. "25 {coin}"), one more line when the village is whole again. */
export function homeRewardTalk(vi: number, village: string, coins: string, restored: boolean): Talk {
  return one('homeReward', vi, [villageText('homeReward1', { village, n: coins }), ...(restored ? [villageText('homeRewardWhole', { village })] : [])], villageText('homeReply'))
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

/** Q475: the mayor's intro conversation of a new game (the player ended up here after a storm, remembers nothing, and is given a boat to find some answers). Ends with the `introDone` act when the reply is chosen. */
export function introTalk(vi: number, village: string): Talk {
  const lines = [talkText('introLine1', { village }), talkText('introLine2', { village }), talkText('introLine3', { village }), talkText('introLine4', { village })]
  return { start: 'intro', nodes: { intro: { id: 'intro', speaker: { role: 'mayor', vi }, lines, choices: [{ id: 'intro', label: talkText('introReply'), act: 'introDone' }] } } }
}

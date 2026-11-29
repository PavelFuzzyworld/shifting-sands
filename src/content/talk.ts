// THE WORDS ARE IN src/content/text/en/talk.yaml (Q776): what people say in conversations (src/sim/conversation.ts, built by src/sim/talks.ts) and the words round the conversation screen.
// `{village}`, `{n}` are filled by `talkText`.
import EN from './text/en.gen.ts'
export type TalkTextId =
  | 'welcomeFirst1' | 'welcomeFirst2' | 'welcomeFirst3' | 'welcomeAgain'
  | 'welcomeReply'
  // The new game's opening conversation with the home village's mayor (Q475).
  | 'introLine1' | 'introLine2' | 'introLine3' | 'introLine4' | 'introReply'
  // Q591 slice 8: the DEV test conversation with several replies (the 'talk-choices' scene only; never in the game).
  | 'testAsk' | 'testMore' | 'testMoreReply' | 'testPay' | 'testPayNote' | 'testAgain' | 'testBye'
  // The conversation screen's own words (the pad footer's labels; the keyboard's footer is `talkFooter()` in src/input/bindings.ts).
  | 'next' | 'finish' | 'showAll' | 'reply' | 'pause'

export const TALK_TEXT: Record<TalkTextId, string> = EN.talk

export const talkText = (id: TalkTextId, v: { village?: string; n?: number } = {}): string =>
  TALK_TEXT[id].replaceAll('{village}', v.village ?? 'the village').replaceAll('{n}', String(v.n ?? 0))

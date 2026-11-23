// PLACEHOLDER TEXT (Q304, Q469): what people say in conversations (src/sim/conversation.ts, built by src/sim/talks.ts) and the words round the conversation screen.
// Pavel rewrites ALL of this before launch; keep the ids, change the words. `{village}`, `{n}` are filled by `talkText`.
export type TalkTextId =
  | 'welcomeFirst1' | 'welcomeFirst2' | 'welcomeFirst3' | 'welcomeAgain'
  | 'welcomeReply'
  // The new game's opening conversation with the home village's mayor (Q475).
  | 'introLine1' | 'introLine2' | 'introLine3' | 'introLine4' | 'introReply'
  // Q591 slice 8: the DEV test conversation with several replies (the 'talk-choices' scene only; never in the game).
  | 'testAsk' | 'testMore' | 'testMoreReply' | 'testPay' | 'testPayNote' | 'testAgain' | 'testBye'
  // The conversation screen's own words (the pad footer's labels; the keyboard's footer is `talkFooter()` in src/input/bindings.ts).
  | 'next' | 'finish' | 'showAll' | 'reply' | 'pause'

export const TALK_TEXT: Record<TalkTextId, string> = {
  welcomeFirst1: 'Welcome to {village}! We have not had a visitor from the sea in a long time.',
  welcomeFirst2: 'Tie up and stay as long as you like. Ask for anything you need.',
  welcomeFirst3: 'Once {village} is back on its feet, you will be able to trade here, repair your boat and more.', // (Q539, Pavel 2026-11-21)
  welcomeAgain: 'Welcome back to {village}!',
  welcomeReply: 'Thank you.',
  introLine1: 'There you are! We found you on the sand after the storm, more dust than person. Welcome to {village}.',
  introLine2: 'Do you remember your name? Where you came from? No? Rest easy; the storm took a lot of us by surprise, and it took more than a few memories.',
  introLine3: 'The sand has swallowed the old harbours and the other villages are cut off. But the sea of sand is not empty. Somebody out there will know who you are.',
  introLine4: 'Take the sailboat at the pier: it is yours now. Sail out, find some answers, and come back whenever you need a friend.',
  introReply: 'I will find out.',
  testAsk: 'A test conversation with several replies. What would you like to do?',
  testMore: 'There is nothing more to tell: this conversation only tests the replies.',
  testMoreReply: 'Tell me more',
  testPay: 'Pay 1000 coins',
  testPayNote: 'too dear',
  testAgain: 'Ask again',
  testBye: 'Goodbye',
  next: 'next',
  finish: 'finish line',
  showAll: 'show all',
  reply: 'reply',
  pause: 'pause',
}

export const talkText = (id: TalkTextId, v: { village?: string; n?: number } = {}): string =>
  TALK_TEXT[id].replace('{village}', v.village ?? 'the village').replace('{n}', String(v.n ?? 0))

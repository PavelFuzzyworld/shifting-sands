// PLACEHOLDER TEXT (Q304): the Almanac (Q544), the Logbook's tab of things the player has come across: one entry per kind of thing, unlocked the first time it is seen (src/sim/almanac.ts).
// Pavel rewrites ALL of this before launch; keep the ids, change the words. A title is short (it is a row of the list; a 667 px wide phone shows two columns of rows); a text is a few short
// paragraphs ('\n' starts a new one): what it is, what it does, what to do about it. No numbers that can be tuned, no dev words. `{n}`, `{of}`, `{title}` and `{button}` are filled by `almanacText`.
export type AlmanacId = 'villages' | 'marinas' | 'pirates' | 'pirateLine' | 'trains' | 'traders' | 'liners' | 'skiffs' | 'ghost' | 'cats' | 'housecats' | 'herds' | 'sandfish' | 'storms' | 'finds' | 'races'

export const ALMANAC_TEXT: Record<AlmanacId, { title: string; text: string }> = {
  villages: { title: 'Villages', text: 'Every village keeps its own docks and its own people. Sail near one and it is found, and it shows on your map for good.\nSome of their people were lost in the desert. Bring them home and the village is whole again. A village with a dock can trade.' },
  marinas: { title: 'Houseboat villages', text: 'On the flat sand a few houseboats lie moored along a plank walkway, with a quay at the near end. Somebody always lives aboard.\nTie up at the quay and the keeper buys your supplies, tells you how the villages are doing and lets you sleep until morning. Small boats from the villages call there too.' },
  pirates: { title: 'Pirates', text: 'Pirate bands patrol the sand between the villages. They stalk any armed ship that comes near, and a close one brings a fight.\nThey ignore sailboats and dinghies, so a small boat can pass them by. Sink them, let them go, or take their cargo. Dust hides you from them.' },
  pirateLine: { title: 'The pirate line', text: 'A long line of the biggest pirate ships sails guard along one edge of the world. Nothing crosses it unseen.\nThey fire on any ship that comes close, armed or not, and what lies behind them is cut off from the villages. Something is hidden back there.' },
  trains: { title: 'Trains', text: 'Long trains of linked boats wander the desert on a whim, never stopping and never turning back. They are heavy and they do not give way.\nYou can draw up alongside one and ride with it. Keep clear of the front, and watch which way it heads.' },
  traders: { title: 'Trade ships', text: 'Trade ships sail between the villages on their routes, carrying goods and passengers. They load and unload at the docks.\nTravellers who step off far from home can climb aboard one and find their own way back. Give way to them: they are big and slow to turn.' },
  liners: { title: 'Liners', text: 'The liners are the largest ships on the sand. They sail between the two biggest villages and wait for hours at an anchorage off each one.\nThey turn very slowly, so give them room. They are a sure sign of how big a village has grown.' },
  skiffs: { title: 'Skiffs', text: 'Small boats of every kind work the water near the villages: rowing boats, fishing boats, little sails, canoes.\nThey run errands between villages, tie up beside the big ships, and come and go as they like. They are quick to dodge, so a friendly wave is enough.' },
  ghost: { title: 'The ghost ship', text: 'After dark a pale ship drifts across the open sand, and you can see right through it. Nobody aboard answers a hail.\nIt comes with the night and is gone by day. Where it goes, and why, nobody in the villages will say.' },
  cats: { title: 'Big cats', text: 'Big cats prowl the open sand in small groups. They hunt the herds, and they fight each other over a kill.\nThey keep to themselves, so there is no harm in watching from the deck. They tread furrows in the sand like any other animal.' },
  housecats: { title: 'House cats', text: 'Small cats live round some villages, on the sand outside the gates. They doze in the sun, wander about and run for cover when a ship tears past.\nNobody owns them, and everybody feeds them. Slow down and they will come back out.' },
  herds: { title: 'Herds', text: 'Cows and deer graze in small herds on the green patches of the desert, and drift from one patch to the next.\nThey keep away from ships and run when a big cat comes near. A herd is a good sign that a village is not far.' },
  sandfish: { title: 'Sand fish', text: 'Sail fast over the dunes, far from any village, and a school of sand fish leaps up ahead of the bow. Each one has its own size and its own mind.\nThey scatter when a ship comes close, and they leave faint furrows in the sand.' },
  storms: { title: 'Dust storms', text: 'Dust storms roll across the desert, a wall of sand you can see from far off. A message names each one: squall, dust storm, haboob or, rarely, the Fury, which can lift a ship and throws lightning (a glowing ring marks where a bolt will fall).\nInside, you can barely see, and pirates cannot see you either. When a storm blows itself out it leaves things uncovered in the sand.' },
  races: { title: 'Races', text: 'Most villages have a race course nearby. Ask the Mayor to race and a start gate appears in the sand.\nSail through it and the clock starts. Take each gate in order, the right way through, and finish at the checkered gate. Miss one and the race is lost. Hold the interact button to quit.\nBronze, silver and gold wait for the fast. Your best times are kept in the Logbook.' },
  finds: { title: 'Finds in the sand', text: 'Chests, crates and old wrecks lie half buried in the open sand. Sail close and they show on your map.\nSlow down beside one and hold the button to dig it out. Whatever is inside is yours, and coins go in your purse.' },
}

export type AlmanacPageTextId = 'title' | 'status' | 'statusEntry' | 'more' | 'back' | 'new' | 'empty' | 'notice' | 'noticeTouch'

export const ALMANAC_PAGE_TEXT: Record<AlmanacPageTextId, string> = {
  title: 'Almanac',
  status: 'Entries found: {n} of {of}',
  statusEntry: '{title} ({n}/{of})',
  more: 'More ({n}/{of})',
  back: 'Back to the Almanac',
  new: 'new',
  empty: 'Nothing found yet',
  notice: 'Almanac: new entry: {title}. Open with {button}',
  noticeTouch: 'New in the Almanac: {title}', // (touch: shorter, the Book button is on screen; Pavel 2026-11-21)
}

export const almanacText = (id: AlmanacPageTextId, v: { n?: number; of?: number; title?: string; button?: string } = {}): string =>
  ALMANAC_PAGE_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{of}', String(v.of ?? 0)).replace('{title}', v.title ?? '').replace('{button}', v.button ?? '')

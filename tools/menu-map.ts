// The MENU MAP (Pavel 2026-11-24: "a tool to create a diagram that shows the current menus and their choices ... examine this information from a more compact view"): one HTML page with every
// in-game and out-of-game menu, each screen's rows in order and HOW each row is chosen (press, hold, value, press twice, back), greyed rows, and where a row leads. It is built from the
// game's own PURE row builders (src/sim/visit.ts, trainMenu.ts, titleMenu.ts, pauseMenu.ts, aimUi.ts, book.ts, talks.ts) and the shared menu core's `isInstant`, so it always shows the code as
// it is. The village list is drawn from a few sample states (everything on offer, lumber aboard, Harold's photo taken, the shout form): a row seen only in one of them is tagged with it.
// Run: node --experimental-strip-types tools/menu-map.ts [out.html]   (default: screenshots/<date>-menu-map.html; screenshots/ is local only)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isInstant, type MenuRow, type MenuSpec } from '../src/sim/menuList.ts'
import { parentScreen, visitSpec, type Screen } from '../src/sim/visit.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import { TIER_ORDER } from '../src/sim/shipSwitch.ts'
import { trainRows, trainSpec } from '../src/sim/trainMenu.ts'
import { titleRows, titleSpec } from '../src/sim/titleMenu.ts'
import { MENU_TABS, menuItems, pauseSpec } from '../src/sim/pauseMenu.ts'
import { outcomeRows, questionRows } from '../src/sim/aimUi.ts'
import { battleText } from '../src/content/battle.ts'
import { CHANNEL_TEXT, TITLE_TEXT, TRAVEL_TEXT } from '../src/content/menu.ts'
import { ABOUT_TEXT } from '../src/content/about.ts'
import { BOOK_TABS, bookTabName } from '../src/sim/book.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { Talk } from '../src/sim/conversation.ts'
import { askTalk, haroldAskTalk, haroldThanksTalk, homeMessageTalk, introTalk, newsTalk, ownHomeMessageTalk, sailTipsTalk, stepOffMessageTalk, timberRewardTalk, welcomeTalk } from '../src/sim/talks.ts'
import { replySpec, newTalk } from '../src/sim/conversation.ts'

const d0 = new Date(), today = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}` // (the local date: screenshot names start with it)
const out = process.argv[2] ?? `screenshots/${today}-menu-map.html`

type Way = 'press' | 'hold' | 'value' | 'value-pick' | 'value-hold' | 'twice' | 'back' | 'tab'
interface Row { id: string; label: string; way: Way; enabled: boolean; note?: string; desc?: string; to?: string; only?: string }
interface Card { id: string; title: string; sub?: string; rows: Row[] }
interface Group { title: string; intro: string; cards: Card[] }

/** How the shared menu core chooses this row (src/sim/menuList.ts). */
function wayOf(spec: MenuSpec, r: MenuRow): Way {
  if (r.confirm) return 'twice'
  const instant = isInstant(spec, r)
  if (r.value) return r.pick ? 'value-pick' : instant ? 'value' : 'value-hold' // (a `pick` value row: Left / Right step it, Cross CHOOSES it)
  if (r.back) return instant ? 'back' : 'hold'
  return instant ? 'press' : 'hold'
}
const rowOf = (spec: MenuSpec, r: MenuRow & { desc?: string }, label = r.label): Row => ({ id: r.id, label: r.value?.text && !label.includes(r.value.text) ? `${label}: ${r.value.text}` : label, way: wayOf(spec, r), enabled: r.enabled, ...(r.note ? { note: r.note } : {}), ...(r.desc ? { desc: r.desc } : {}), ...(r.hidden ? { only: `hidden: ${r.hidden}` } : {}) })
const words = (id: string): string => id.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())

// ---- the village list: sample states ----
const skills = { pilot: 2, fighter: 1, trader: 3, engineer: 0 }
const base: VillageInfo = {
  name: 'Saltwick', slot: 0, slots: 2, people: 14, lost: 2, home: 2, trading: true, aboardHere: 0, goods: 6, shipped: 2,
  moreDocks: true, timber: { aboard: 0, asked: false }, hull: { now: 9, max: 12, coins: 80 }, logo: { icon: 'star', colour: 'teal', editing: false },
  pickUp: { n: 2, room: 3 }, sleep: { ok: true },
  ships: { current: 'shipSmall', offers: TIER_ORDER.map((id) => (id === 'shipSmall' ? { id, block: { why: 'current' as const } } : { id })), travellers: 1, used: 2, cap: 8, editing: false },
  hire: { offers: [{ name: 'Ann', traits: ['Steady'], skills, cut: 10 }, { name: 'Bo', traits: ['Lucky', 'Loud'], skills, cut: 12 }], free: 1, editing: false },
  trade: { open: true, missing: 0, buy: { n: 4, cost: 40 }, buyMax: 4, coins: 80, sale: { n: 2, gross: 30, profit: 10, pct: 50 }, back: { n: 1, capital: 10 }, aboard: 3, used: 3, cap: 8, editing: false },
  harold: { stage: 0 },
  race: { course: 'Saltwick course', vessel: 'shipSmall', targets: [{ medal: 3, time: 62 }, { medal: 2, time: 73 }, { medal: 1, time: 87 }], medal: 2, best: 70, request: { medal: 3, pay: 35, state: 'open' } }, // (Q239: the Mayor's race rows)
}
const STATES: { tag?: string; info: VillageInfo }[] = [
  { info: base },
  { tag: 'lumber asked + aboard', info: { ...base, timber: { aboard: 4, asked: true } } },
  { tag: 'lumber asked, none aboard', info: { ...base, timber: { aboard: 0, asked: true } } },
  { tag: 'race request accepted', info: { ...base, race: { ...base.race!, request: { medal: 3, pay: 35, state: 'accepted' } } } },
  { tag: 'race medal won', info: { ...base, race: { ...base.race!, request: { medal: 3, pay: 35, state: 'won' } } } },
  { tag: "Harold: photo taken", info: { ...base, harold: { stage: 2 } } },
  { tag: "Harold: Chubs paid (Edith's story)", info: { ...base, harold: { stage: 3 } } },
  { tag: 'Harold: Edith photographed', info: { ...base, harold: { stage: 6 } } },
]
const SHOUT: VillageInfo = { ...base, shout: true, slot: -1 }
const LEADS: Record<string, string> = { mayor: 'visit:mayor', harbour: 'visit:harbour', inn: 'visit:inn', logo: 'visit:logo', ships: 'visit:ships', hireCrew: 'visit:hire', store: 'visit:store', news: 'talk:news', task: 'talk:ask', haroldAsk: 'talk:haroldAsk', haroldShow: 'talk:haroldThanks', undock: '(sails off)' }
const SCREENS: { s: Screen; title: string }[] = [{ s: 'top', title: 'Top' }, { s: 'mayor', title: 'Mayor' }, { s: 'harbour', title: 'Harbour master' }, { s: 'logo', title: 'Sail logo' }, { s: 'ships', title: 'Ships' }, { s: 'inn', title: 'Inn' }, { s: 'hire', title: 'Hire crew' }, { s: 'store', title: 'Store' }]

function villageCard(s: Screen, title: string, states: { tag?: string; info: VillageInfo }[], id: string): Card {
  const rows: Row[] = [], seen = new Set<string>()
  for (const st of states) {
    const spec = visitSpec(s, st.info, 99)
    for (const r of spec.rows) {
      const key = `${r.id}|${r.label}|${r.enabled}`
      if (seen.has(key)) continue
      seen.add(key)
      const row = rowOf(spec, r)
      const to = r.id === 'back' ? `visit:${parentScreen(s)}` : LEADS[r.id]
      if (to) row.to = to
      if (st.tag) row.only = row.only ? `${row.only}; ${st.tag}` : st.tag
      rows.push(row)
    }
  }
  return { id, title, rows }
}
const village: Group = {
  title: 'Village list', intro: 'Docked at a village (src/sim/visit.ts). Sample state: everything on offer; a tag marks a row seen only in another state.',
  cards: [...SCREENS.map(({ s, title }) => villageCard(s, title, STATES, `visit:${s}`)), villageCard('top', 'Shout form: top', [{ info: SHOUT }], 'shout:top'), villageCard('mayor', 'Shout form: Mayor', [{ info: SHOUT }], 'shout:mayor')],
}

// ---- conversations ----
const talkCard = (id: string, title: string, t: Talk): Card => {
  const rows: Row[] = []
  for (const n of Object.values(t.nodes)) {
    const st = newTalk(t); st.node = n.id; st.phase = 'choose'
    const spec = replySpec(st)
    if (spec) rows.push(...spec.rows.map((r) => rowOf(spec, r)))
    else rows.push(...n.choices.map((c): Row => ({ id: c.id, label: c.label, way: 'press', enabled: c.enabled !== false, ...(c.act ? { note: `act: ${c.act}` } : {}) })))
  }
  return { id, title, sub: `${Object.keys(t.nodes).length} node(s)${Object.values(t.nodes).some((n) => n.message) ? ', message box' : ''}`, rows }
}
const talks: Group = {
  title: 'Conversations', intro: 'The replies of every conversation (src/sim/talks.ts). One reply = a press of Cross; 2-4 replies = the shared menu core.',
  cards: [
    talkCard('talk:welcome', 'Welcome', welcomeTalk(0, 'Saltwick', true)),
    talkCard('talk:intro', 'Intro', introTalk(0, 'Saltwick')),
    talkCard('talk:ask', 'Ask for lumber', askTalk(0, 'Saltwick', false)),
    talkCard('talk:news', 'News', newsTalk(0, 'Saltwick', ['(the status lines)'])),
    talkCard('talk:timberReward', 'Lumber reward', timberRewardTalk(0, 'Saltwick', '20')),
    talkCard('talk:haroldAsk', 'Harold asks', haroldAskTalk(0, 'Square')),
    talkCard('talk:haroldThanks', 'Harold thanks', haroldThanksTalk(0, 25)),
    talkCard('talk:sailTips', 'First-sail tips', sailTipsTalk(0, { controls: 'L1', logbook: 'R1', map: 'touchpad' })),
    talkCard('talk:home', 'Travellers home', homeMessageTalk(0, 'Saltwick', ['Ann'], '12', false)),
    talkCard('talk:ownHome', 'Own people home', ownHomeMessageTalk(0, 'Saltwick', ['Ann'], '12')),
    talkCard('talk:stepOff', 'Travellers step off', stepOffMessageTalk(0, 'Saltwick', ['Ann'])),
  ],
}

// ---- the train, the battle ----
const trainCard = (kind: 'passenger' | 'cargo', title: string): Card => { const spec = trainSpec(trainRows({ kind, hull: { now: 9, max: 12, coins: 80 } })); return { id: `train:${kind}`, title, rows: spec.rows.map((r) => ({ ...rowOf(spec, r), ...(r.id === 'undock' ? { to: '(sails off)' } : {}) })) } }
const holdSpec: MenuSpec = { id: 'battle', rows: [], choose: 'hold', circle: 'none' }
const battle: Group = {
  title: 'Train and battle', intro: 'The train menu while locked onto a car (src/sim/trainMenu.ts) and the targeting panel (src/sim/aimUi.ts).',
  cards: [
    trainCard('passenger', 'Train: Express'), trainCard('cargo', 'Train: Freight'),
    { id: 'battle:strip', title: 'Battle strip', sub: 'value rows: Left / Right pick the option', rows: (['cannons', 'defence', 'interact', 'leave'] as const).map((e): Row => ({ id: e, label: battleText(e), way: e === 'leave' ? 'hold' : 'value-hold', enabled: true, ...(e === 'cannons' ? { only: 'a ship with cannons' } : {}) })) },
    { id: 'battle:yield', title: 'Give up?', rows: questionRows().map((r) => rowOf(holdSpec, r)) },
    { id: 'battle:loot', title: 'Outcome: loot', rows: outcomeRows('loot').map((r) => rowOf(holdSpec, r)) },
    { id: 'battle:continue', title: 'Outcome: continue', rows: outcomeRows('continue').map((r) => rowOf(holdSpec, r)) },
  ],
}

// ---- system menus ----
const tSpec = titleSpec(titleRows({ returning: true, storyDone: true, dev: true, trains: [0, 1] }), true, { name: 'Express', several: true }, { name: 'last location', several: true })
const title: Card = { id: 'title', title: 'Main menu', sub: 'story finished + local run: every row', rows: tSpec.rows.map((r) => rowOf(tSpec, r, TITLE_TEXT.rows[r.id as keyof typeof TITLE_TEXT.rows] ?? r.id)) }
// The pause menu's labels live in src/ui/pauseMenu.ts (LABEL), which needs the engine: read its plain-string entries from the source, the few that name content constants here.
const LABEL_SRC = /const LABEL: Record<MenuItem, string> = \{(.*)\}\n/.exec(readFileSync('src/ui/pauseMenu.ts', 'utf8'))?.[1] ?? ''
const PAUSE_LABEL: Record<string, string> = { ...Object.fromEntries([...LABEL_SRC.matchAll(/(\w+): '([^']*)'/g)].map((m) => [m[1]!, m[2]!])), travel: TRAVEL_TEXT.row, source: ABOUT_TEXT.source, diary: ABOUT_TEXT.diary, channel: CHANNEL_TEXT.label, perfReport: 'Send performance report', aboutText: '(the About text box)' }
const pauseCards: Card[] = MENU_TABS.map((tab, t) => { const spec = pauseSpec(menuItems(false, true, t, false, true, true, true)); return { id: `pause:${tab}`, title: `Pause: ${words(tab)}`, sub: 'desktop, local run', rows: spec.rows.map((r) => rowOf(spec, r, PAUSE_LABEL[r.id] ?? words(r.id))) } })
const book: Card = {
  id: 'book', title: 'Logbook tabs', sub: 'rows depend on the game; held rows listed', rows: [
    ...BOOK_TABS.map((t): Row => ({ id: t, label: bookTabName(t), way: 'tab', enabled: true, ...(t === 'photos' ? { only: "after Harold's camera" } : t === 'races' ? { only: 'after a first finished race' } : {}) })),
    { id: 'timber', label: 'Inventory: Lumber (toss)', way: 'hold', enabled: true },
    { id: 'goods', label: 'Inventory: a supplies lot (toss)', way: 'hold', enabled: true },
    { id: 'letgo', label: 'Crew: let a hand go', way: 'hold', enabled: true },
    { id: 'skill', label: 'Crew > Skills: add a point', way: 'hold', enabled: true },
    { id: 'respec', label: 'Crew > Skills: respec', way: 'hold', enabled: true },
    { id: 'village', label: 'Villages: travel to a village (Square: waypoint)', way: 'hold', enabled: true },
    { id: 'place', label: 'Villages: waypoint on a village you cannot travel to', way: 'press', enabled: true },
    { id: 'course', label: 'Races: waypoint on a course\'s start gate', way: 'press', enabled: true },
  ],
}
const system: Group = { title: 'System menus', intro: 'Out-of-game and system menus: single press, except the rows marked.', cards: [title, ...pauseCards, book] }

const GROUPS = [village, talks, battle, system]

// ---- the page ----
const esc = (s: string): string => s.replace(/\uE000/g, '🪙').replace(/\uE001/g, '🛡').replace(/[\uE010-\uE01F]/g, '[button]').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const WAY_LABEL: Record<Way, string> = { press: 'press', hold: 'hold', value: '◀ ▶', 'value-pick': '◀ ▶ + press', 'value-hold': '◀ ▶ hold', twice: 'press ×2', back: 'back', tab: 'L1 / R1' }
const count = (w: Way[]): number => GROUPS.flatMap((g) => g.cards.flatMap((c) => c.rows)).filter((r) => w.includes(r.way)).length
const rowHtml = (r: Row): string => `<li class="row${r.enabled ? '' : ' off'}"${r.desc ? ` title="${esc(r.desc)}"` : ''}>
  <span class="way w-${r.way}">${WAY_LABEL[r.way]}</span>
  <span class="lbl">${esc(r.label)}${r.note ? ` <span class="note">${esc(r.note)}</span>` : ''}${r.only ? ` <span class="only">${esc(r.only)}</span>` : ''}</span>
  ${r.to ? `<a class="to" href="#${esc(r.to.replace(/[^a-z0-9]+/gi, '-'))}">→ ${esc(r.to.replace(/^visit:/, ''))}</a>` : ''}
</li>`
const cardHtml = (c: Card): string => `<section class="card" id="${esc(c.id.replace(/[^a-z0-9]+/gi, '-'))}"><h3>${esc(c.title)}</h3>${c.sub ? `<p class="sub">${esc(c.sub)}</p>` : ''}<ol>${c.rows.map(rowHtml).join('')}</ol></section>`
const html = `<title>Shifting Sands Menus</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600&family=Special+Elite&display=swap">
<style>
/* Layout: a logbook page; one band per menu family, cards in a wrapping grid, rows as one-line entries with a chip for how they are chosen. */
:root {
  --bg: #efe6d3; --card: #f8f2e4; --ink: #2f2418; --muted: #7a6a55; --rule: #d6c7aa;
  --press: #2d6a8a; --hold: #b0661a; --value: #5a7a3a; --twice: #8a3d5c; --back: #6b6b6b;
  --display: "Special Elite", "Courier New", monospace; --body: "Fraunces", Georgia, serif;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #1e1913; --card: #29221a; --ink: #eee3cf; --muted: #a8977d; --rule: #4a3e30; --press: #6fb3d6; --hold: #e7a356; --value: #9cc472; --twice: #d886a8; --back: #a9a9a9; color-scheme: dark } }
:root[data-theme="dark"] { --bg: #1e1913; --card: #29221a; --ink: #eee3cf; --muted: #a8977d; --rule: #4a3e30; --press: #6fb3d6; --hold: #e7a356; --value: #9cc472; --twice: #d886a8; --back: #a9a9a9; color-scheme: dark }
body { background: var(--bg); color: var(--ink); font-family: var(--body); font-size: 14px; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 24px 48px }
h1, h2, h3 { font-family: var(--display); font-weight: 400; text-wrap: balance; margin: 0 }
h1 { font-size: 1.9rem } h2 { font-size: 1.35rem; border-bottom: 1px solid var(--rule); padding-bottom: 4px } h3 { font-size: 1.02rem }
header, main { max-width: 1400px; margin: 0 auto }
header { display: flex; flex-direction: column; gap: 8px; margin-bottom: 20px }
.meta { color: var(--muted); margin: 0 }
.legend { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; margin: 4px 0 0; padding: 0; list-style: none }
.legend li { display: flex; gap: 6px; align-items: center; color: var(--muted) }
main { display: flex; flex-direction: column; gap: 28px }
.group { display: flex; flex-direction: column; gap: 10px }
.intro { color: var(--muted); margin: 0; max-width: 70ch }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; align-items: start }
.card { background: var(--card); border: 1px solid var(--rule); border-radius: 4px; padding: 10px 12px; min-width: 0; scroll-margin-top: 16px }
.card:target { outline: 2px solid var(--hold) }
.sub { color: var(--muted); font-size: 0.8rem; margin: 2px 0 0 }
ol { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 3px }
.row { display: grid; grid-template-columns: 5.6em 1fr auto; gap: 8px; align-items: baseline; padding: 2px 0; border-top: 1px dotted var(--rule) }
.row:first-child { border-top: 0 }
.row.off .lbl { color: var(--muted); font-style: italic }
.lbl { min-width: 0; overflow-wrap: anywhere }
.way { font-family: var(--display); font-size: 0.72rem; letter-spacing: 0.04em; text-align: center; border-radius: 3px; padding: 1px 4px; border: 1px solid currentColor; white-space: nowrap }
.w-press { color: var(--press) } .w-hold, .w-value-hold { color: var(--hold); font-weight: 600; border-width: 2px } .w-value, .w-value-pick { color: var(--value) } .w-tab { color: var(--muted) } .w-twice { color: var(--twice) } .w-back { color: var(--back) }
.note { color: var(--muted); font-size: 0.82rem }
.only { font-size: 0.72rem; color: var(--twice); border: 1px dashed currentColor; border-radius: 3px; padding: 0 4px; white-space: nowrap }
.to { color: var(--press); font-size: 0.8rem; text-decoration: none; white-space: nowrap }
.to:hover, .to:focus-visible { text-decoration: underline }
a:focus-visible { outline: 2px solid var(--hold); outline-offset: 2px }
</style>
<header>
  <h1>Shifting Sands menus</h1>
  <p class="meta">Built ${today} by <code>node tools/menu-map.ts</code> from the game's own row builders. ${count(['hold', 'value-hold'])} held rows, ${count(['press', 'value', 'value-pick', 'back', 'twice'])} instant rows. Hover a row for its description; greyed rows are in italics.</p>
  <ul class="legend">${(Object.keys(WAY_LABEL) as Way[]).map((w) => `<li><span class="way w-${w}">${WAY_LABEL[w]}</span>${{ press: 'Cross goes down', hold: `Cross held ${TUNING.holdList.hold} s`, value: 'Left / Right (or Cross, forward) step it', 'value-pick': 'Left / Right step it, Cross chooses', 'value-hold': 'Left / Right step it, hold to do', twice: 'press, then press again', back: 'goes back (press)', tab: 'a tab: L1 / R1 (Q / E) switch' }[w]}</li>`).join('')}</ul>
</header>
<main>
${GROUPS.map((g) => `<section class="group"><h2>${esc(g.title)}</h2><p class="intro">${esc(g.intro)}</p><div class="grid">${g.cards.map(cardHtml).join('')}</div></section>`).join('\n')}
</main>
`
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, html)
console.log(`menu map: ${GROUPS.reduce((n, g) => n + g.cards.length, 0)} menus -> ${out}`)

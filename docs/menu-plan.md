# Q591: one menu system for the whole game, plan

Status: S1 BUILT 2026-11-22 (`src/sim/menuList.ts`, `src/sim/menuPointer.ts`, `test/menuList.test.ts`); S2 BUILT 2026-11-22 (the village list and the train menu on it, Circle-back removed); S3 BUILT 2026-11-22 (the sail logo screen = village screen 'logo'); planned the same day; Pavel ANSWERED the questions the same day (section 6). Pavel's request (binding): "STANDARDIZE THE MENUS across the whole game (also decide the general row limit: '3 choices + Back' is a leftover of the Q471 dial, not technical): categorize the existing menus, isolate strange patterns (e.g. choosing the player logo), then rewrite every interface on the same underlying classes so they can be reused across the project." Must make Q592 (dev mode shows every choice and allows taking it) and Q593 (one dev-override API) easy. Standing rules kept: expensive in-world choices are HELD (0.6 s ring), cheap ones instant, system menus single-press; pad + keys + mouse + touch; constant menu scale, wrap not widen (Q606); touch 800x330, 667x375, 844x390. Line numbers in main.ts are approximate.

## 1. Inventory (a snapshot from before S1, not updated as slices land; since S2 the village list and the train menu run on `runMenu` and Circle no longer goes up a level)

| # | Interface | Where | Choose | Rows / scroll |
|---|---|---|---|---|
| 1 | Village list (top / mayor / harbour / inn / ships; shout variant) | `sim/visit.ts` (`screenChoices`, `categoryChoices`, `shipChoices`), `sim/villageMenu.ts` (`villageListRects`, `VISIT_ROWS_MAX` 4), main.ts `stepHoldMenu` (~1133), dock branch (~4305) | HOLD; Circle = up a level | 3 + Back, no scroll; `shipChoices` slices to 3 |
| 2 | Sail logo screen (Emblem, Colour, Done) | `villageMenu.ts` `logoRows` / `villageRows`, `dockFlow.ts` `menuStep`, main.ts `adjustDockRow` + tap / mouse block (~4286-4335) | PRESS; Left / Right adjust | 3 |
| 3 | Train menu | `sim/trainMenu.ts` (`TRAIN_LIST_ROWS` 6), main.ts (~4317) | HOLD; Undock last | 6; 2 columns on touch |
| 4 | Battle strip (Cannons / Brace / Patch / Hail / Yield / Back), ammo, targets | `sim/aimUi.ts` (own `hold` / `latch`, 2-column grid), main.ts `stepAim` (~2125, own pointer code) | HOLD | 5 + Back |
| 5 | Yield question, fight outcome rows | `aimUi.ts` `questionRows`, `outcomeRows` | HOLD | 1-2 |
| 6 | Conversations, message talks, sail tips | `sim/conversation.ts` (`MAX_CHOICES` 4, `pick` never fed), `ui/conversation.ts` | PRESS (next / single reply) | 1 reply today |
| 7 | Pause menu tabs | `sim/pauseMenu.ts`, `pauseMenuRows.ts` (action / toggle / picker / level), `ui/pauseMenu.ts` | PRESS; press-twice confirms (Reset everything, Version) | scrolls (Q596) |
| 8 | Logbook (Quests, News, Almanac, Inventory / Crew / Purse / Ship) | `book.ts`, `quests.ts` (`QUEST_ROWS_MAX` 6), `eventLog.ts`, `almanac.ts`, `toss.ts`; main.ts `stepQuests` (~2518) | PRESS; toss lumber press-twice | pages |
| 9 | Main / title menu | `sim/titleMenu.ts` (`confirming`; `armed` since S6), main.ts `stepTitleMenu` (~2625) | PRESS; New game press-twice | 2-5 |
| 10-13 | Map cursor, prompts / holds (dock, board, Skip, build), toasts, dev rows | various | not menus: unchanged | |

## 2. Categories and odd ones

A. in-world hold list (1, 3, 4, 5) · B. system list (7, 8, 9) · C. value rows (2, pause toggles / pickers / levels) · D. paged text with replies (6, Almanac entry, About; About became one scrolled text in Q646) · E. not menus (10-13).

Odd ones: (1) the sail logo screen is the last press list in the village hub, on its own engine (`dockFlow` `menuStep`, `dock.menu.sel`, ~50 lines in main.ts), Circle = Done; (2) four copies of press-twice confirm (pause Reset / Version, title New game, Logbook toss; tossing lumber is an expensive in-world decision, so by the hold rule it should be held); (3) the battle strip has its own hold state and pointer code; (4) pointer handling (hover, press-on-row, finger hold, `spendMenuFingers`) is written three times in main.ts; (5) the "hold off" release is a hand-kept fan-out (~4225) each new menu must join (it caused review bugs); (6) conversation choices have a `pick` index but nothing draws or steps 2-4 replies; (7) the Ships screen truncates to 3 because of 3 + Back (also blocks a Q592 show-all); (8) footers are hand-written per drawer.

## 3. Target design

- **`src/sim/menuList.ts` (pure, builds on `holdList.ts`):** `MenuRow { id, label, note?, desc?, enabled, choose?: 'hold' | 'press', value?: { text }, back?, confirm?, hidden?: string, devOk? }`, `MenuSpec { id, rows, choose, circle: 'back' | 'none', limit? }` (`nav: 'grid2'` comes with S5, the battle strip being its only user), `MenuState` = HoldList + scroll `first` + `armed` (the one press-twice confirm), `stepMenu(state, spec, input, dt, dev) -> { kind: none | picked | refused | adjust | armed | back, row, dir, moved }`, `shownRows(spec, dev)` (hidden rows dropped unless `dev.menuAll`; `devOk` rows takeable then, note 'dev'), `menuProblems(spec, max?)`.
- **`src/sim/menuPointer.ts`:** `pointerStep(state, sample)` (the caller hit-tests the rects: `sample.over`) -> press / pointerRow / hover: the `stepHoldMenu` pointer code moved out and tested; the battle strip uses it too.
- **Layout:** the hub layout (`villageListRects`, renamed `listRects`) gains a scroll window (`scrollWindow` from uiKit) past the limit. The pause menu keeps its own layout.
- **`src/ui/menuList.ts`** (absorbs `ui/holdList.ts`): `drawMenuRows` (ring + glyph on the focused hold row only, value arrows, more-marks when scrolled), `menuFooter(spec)` generated. `drawHubMenu` stays the panel.
- **main.ts runner:** one `runMenu(handle)` per tick for the top menu (input, pointer, step, sounds); a registry (`menus.active(id)`) does the hold-off for every menu not on screen (replaces the ~4225 fan-out).
- **Dev seam:** `DevOverrides.menuAll` (later `costs`), `NO_DEV` until Q593; builders (`screenChoices`, `shipChoices`, `trainRows`, `questionRows`) return EVERY row and mark unaffordable / current ones `hidden` / `devOk` instead of filtering.

## 4. Slices (each shippable; full quick suite + reviewer + screenshots each; decisions.md, docs/develop.md "Menus", CHANGELOG)

1. **S1 pure core, no callers:** `menuList.ts`, `menuPointer.ts` + tests (port `holdList.test.ts` cases: latch, refusal once per hold, focus wrap, press-then-hold, rows changing under focus; plus value rows, press rows, armed confirm, back, scroll, `shownRows` under dev).
2. **S2 village list + train menu on `runMenu`** (no behaviour change): registry, generated footers. Guards `visit`, `villageMenu`, `trainMenu`, `holdList`, `touch`, `controls` tests; shots q583 / q584 / `screenshots.mjs menu-ui` at all sizes.
3. **S3 sail logo = village-list screen `'logo'` under the Harbour master:** Emblem / Colour value rows (instant), Back; deletes `logoRows` / `villageRows` / `dock.menu.sel` / the docked `menuStep` path / the main.ts tap block. Tests `dockFlow`, `villageMenuAdjust`, `visit`, `logos`; shots `logo-shots`.
4. **S4 row limit** (`MENU_ROWS_MAX` = 6 exists since S1; Pavel's answer 1): apply it; `shipChoices` all tiers, current one `hidden: 'current'`; `menuProblems` over every builder; touch fit >= 44 px at all three sizes with the speaker. DONE 2026-11-22: the village panel has `visitPlaces(n)` places (4 on ordinary screens, up to 6), drawers take `menuView`; see decisions.md.
5. **S5 battle on the shared pieces:** HoldList, `pointerStep`, grid nav, ammo as a value row. Tests `aimUi`, `aimLayout`, `fightFlow`, `fightShow`; shots q497 / q585. DONE 2026-11-22: `stripRows`, `gridMove`, held value rows, `pointerStep` for the strip and its lists; see decisions.md.
6. **S6 one confirm pattern:** pause Reset / Version, title New game = `confirm` press rows; toss lumber a hold row (if Pavel agrees); remove the three `confirming` state machines. DONE 2026-11-22: `pressConfirm` / `disarm` (menuList.ts) shared by the core, the pause menu and the title menu (`armed` = the row's id; both `confirming` fields gone); toss lumber moved to S7 (it needs the Logbook on the core to be a hold row); see decisions.md.
7. **S7 Logbook + title on press `MenuSpec`s,** a shared tab step; the Logbook's toss lumber row becomes a HOLD row (`choose: 'hold'`, Pavel's answer 2; moved from S6) and `tossStep` (src/sim/toss.ts) goes. DONE 2026-11-22: `bookSpecNow` / `titleSpec` on `runMenu`, `BOOK_HOLD_ROWS`, `stepTab`, Circle disarms in every menu; see decisions.md.
8. **S8 conversation replies** (2+ choices = a hold list in the talk panel; one reply = a press; a dev test scene with a 2-choice talk) and the pause menu's row step on the menuList row kinds (its layout, sliders, scrolling stay). DONE 2026-11-22: `replySpec` + `talkLayout(..., replies)`, scene `talk-choices`; `pauseSpec` and the pause `stepMenu` on the core step; see decisions.md. Q591 is complete.

## 5. Questions for Pavel (recommended default in bold)

1. Row limit: (a) 3 + Back, (b) 6 including Back, two columns on touch above 4 (already done by the train menu and tested at 800x330 with the speaker), (c) any number with a scroll window. **(b), with scrolling only past 6.**
2. Tossing lumber in the Logbook: hold instead of press-twice? **Yes, hold.**
3. Reset everything / New game: keep press-twice (system menu rule) or hold? **Keep press-twice (the one shared confirm).**
4. The logo screen's Back row: held like every village Back, or instant? **Held (Circle is instant anyway).**
5. Cross on a value row (Emblem / Colour): step forward or nothing? **Step forward, instant.**
6. Pause menu moved onto the hub panel look too? **No: share the row model and step logic only.**
7. Q592 dev view: L1 held shows hidden rows greyed-but-takeable with a "dev" note, and taking one skips costs? **Yes to both, local runs only** (Q593 defines the switch).

Risks: touch fit of 6 rows + speaker at 667x375; behaviour drift in S2 / S5 (port the tests first); `?restore` / `uiRestore.ts` must clamp the new screen and row indices.

## 6. Pavel's answers (2026-11-22, binding)

1. Row limit: **6 including Back** (two columns on touch), scrolling only past 6. "agreed"
2. Toss lumber: **a hold.** "yes"
3. Reset everything / New game: **press-twice**, the one shared confirm. "yes"
4. Logo screen Back: **held**, AND **remove Circle** there: "yes, but remove circle, that's one of the only spots, and it's weird to offer it here and nowhere else, consistency issue". ANSWERED 2026-11-22 (Pavel: "Remove everywhere"): **Circle never backs out of an in-game menu** (village list and its sub-screens, logo screen, Ships, train menu, battle); the Back row (held) is the way back; Circle stays for Skip in scenes and for going back in the out-of-game menus (pause, title). Background: the planner's inventory says Circle / Backspace / Esc also go back a level on the village list's sub-screens (mayor / harbour / inn / ships) and is Done on the logo screen; Circle does nothing in the battle strip, the yield question and the train menu. So the consistent rule is either "Circle never backs out of an in-game menu" (remove it from the village sub-screens too) or "Circle backs out everywhere".
5. Cross on a value row: **step forward, instant.** "yes"
6. Looks: **two looks**: "pause menu is an out-of-game menu, while the village's panel (and the logbook) are both in-game menus. there has to be a different look to both." So the IN-GAME menus (village panel, train menu, Logbook, battle strip, talks) share one look (the hub panel), the OUT-OF-GAME menus (pause menu, main / title menu) share another; both run on the same row model and step logic.
7. Dev view (Q592): **L1 held shows hidden rows greyed-but-takeable with a "dev" note, and taking one skips costs**, local runs only. "yes, exactly"

## Q627 follow-up (2026-11-23)
Long in-game lists now scroll with a pinned Back / Close, small up / down arrow buttons at the right of the rows and hold-to-repeat on up / down in every menu (answers in decisions.md "Q627 / Q633 / Q634"; code notes in docs/develop.md "Scrolling lists"). The Logbook's Log and Almanac are single lists (no Older / Newer pages). The pause menu keeps its own scroll bar (out-of-game look).

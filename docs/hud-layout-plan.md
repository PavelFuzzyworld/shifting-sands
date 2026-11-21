# Q328: HUD layout rework (the 0.1.0 headline), plan

Status: BUILT 2026-11-16 (uncommitted, awaiting Pavel's test), with Pavel's answers (section 5) applied; see decisions.md "Q328: the HUD layout" for what was decided on the way. Made 2026-11-16 (planner pass, read-only), after Q331 / Q335 / Q354.

Pavel's rule (2026-11-15): **nothing in the CENTRE of the screen during play; persistent info (minimap, time, speed, later money / hull) in the CORNERS; short-lived text (toasts, prompts, "why not" reasons) on the EDGES.** Only modal menus (pause, village / train / quests, map, panels), cinematics and help the player turns on (controls panel, touch "?") may cover the centre.

Targets: desktop 1280x720 and 1920x1080; touch 800x330, 667x375, 844x390 with iPhone landscape insets (left 47, right 47, bottom 21).

## 1. What sits in the centre today (must move)

1. Touch: the clock, day line, TIME FROZEN and quality line (top middle). The day line (about 190 px) is wider than its 130 px rect and runs into the ? button at 800x330.
2. The waypoint line "Waypoint 420 m NE" (top middle on both; on touch y 92, right under the clock and on the play toast at y 90).
3. Desktop board / dock / train hint (`drawBoardHint`) at y = H - 345 (375 at 720 p: over the ship).
4. Touch "why not" reasons ("Slow down...") at y = H * 0.5.
5. The toast during a cinematic (H - bar - 40).
6. Desktop toast while docked (H - 28, over the controls panel).
7. The scene line on touch (debug / test scenes).
8. The controls panel (bottom centre, about 40 % of the height, on by default): proposed exempt as help (question 4).

Other bugs found: the desktop scene line is squeezed under the key hint line; the fps graph overlaps the wind compass; desktop HUD fonts are fixed pixels (small at 1080 p).

Full inventory (25 elements with file, function and numbers): see the planner's table, summarised here by corner today:
- desktop top-right: key hint line, clock + day line, minimap disc under it; bottom-right: speed; bottom-left: wind compass (off by default), fps graph (debug); bottom centre: controls panel.
- touch top-left: minimap (Pause moved to the top right corner 2026-11-21); top middle: clock; top-right: ? / LAMP / CAM / QUEST / MAP buttons; right edge: throttle lever, interact button above it; bottom-right: speed.

## 2. Proposed layout

- **R1 corners:** minimap TOP-LEFT, clock TOP-RIGHT, speed BOTTOM-RIGHT, future money / hull TOP-RIGHT under the clock (same corners on desktop and touch).
- **R2 message band:** a band on the TOP edge between the top-left and top-right clusters. Line 1 = the interaction prompt or its reason (while it applies), line 2 = the toast (fades). Fixed slots: text never jumps. On touch this is the band Q331 already uses while a menu is open, extended to every mode.
- **R3** waypoint line, then scene line, under the minimap (top-left).
- **R4** the centre rectangle stays empty during play. Desktop centre = x 0.25W-0.75W, y 0.2H-0.8H; touch = x 0.3-0.7 of the safe width, from under the top buttons to 0.2 of the safe height above the bottom.
- **R5** all placement from one pure function `hudLayout(w, h, touch?)` in `src/sim/hudLayout.ts`, tested at every target size: no overlaps, nothing in the centre, inside the safe area, text fits.
- Desktop scale k = clamp(min(W/1280, H/720), 1, 1.5) for every HUD font and rect (question 9).
- Message slot by mode: play = band; hub menu = desktop under the panel, touch the band; cinematic = inside the TOP letterbox bar; paused = today's rules; map = top centre / left of the touch LEGEND button.
- Money / hull (Q319-322): a `status` rect reserved now, nothing drawn.

## 3. Slices

1. `src/sim/hudLayout.ts` (pure) + `test/hudLayout.test.ts` (sizes: 1280x720, 1920x1080, 1024x600, 2560x1440; touch 800x330, 667x375, 844x390 + insets, 932x430 + insets, 800x330 at scale 2; no overlaps, no centre, safe area, text fits with the longest real strings from src/content, message slot never on menu rows / legend). `touchHud` and `desktopMinimapRect` become wrappers.
2. Desktop wiring in `src/main.ts` (`drawClock`, `drawSpeed`, minimap rect, waypoint / scene lines, `drawBoardHint` centred as a group in the band, remove the key hint line if question 5 says so, toast via `messageSlot`).
3. Touch wiring (clock right-aligned under the buttons, reasons in the band, fonts x layout.scale, check `src/input/touchCallouts.ts`).
4. Modes (cinematic toast in the top bar, desktop docked toast under the panel, map).
5. Screenshots: a `hud` group in `tools/screenshots.mjs` (states play, prompt, menu + toast, cinematic + toast, paused, map at all sizes), plus a dev-only `?insets=t,r,b,l` override in `src/input/touchDom.ts` so headless Chrome can show the notch insets.
6. Docs: README (minimap position, a "Screen layout" paragraph), decisions.md (Q328 entry; mark the "clock moved to the top middle" and the Q212 minimap placement as superseded), CHANGELOG, PLAN.md.

Risks: the touch clock is tight at 667x375 (about 140 px wide); the 667x375 band is about 192 px wide (long toasts wrap to 2 lines at about 12 px); on desktop the prompt moves away from the ship (question 2); 1080 p scaling changes every screenshot; the callouts test may need `touchCallouts.ts` edits.

## 4. Questions for Pavel (recommendation first)

1. Minimap corner: (a) TOP-LEFT on desktop and touch, or (b) keep desktop top-right under the clock.
2. Toasts and prompts ("Arrived at X", "Hold to dock", "Slow down"): (a) TOP edge between the corners, or (b) BOTTOM edge.
3. Should the prompt fade after N seconds while it still applies? (a) no (toasts still fade), or (b) yes, after 5 s.
4. Controls panel (bottom centre, on by default): (a) keep it (help you hide with C / Triangle may cover the centre), (b) default it to hidden, or (c) it must leave the centre too (a redesign).
5. The top-right key hint line: (a) remove it (all of it is in the controls panel and the pause menu), or (b) keep a short dim "C: controls" only while the panel is hidden.
6. Minimap: (a) round, radius 13 % of the height, up to 150 px at 1080 p, (b) keep today's 110 px cap, or (c) square.
7. Touch clock text: (a) time + "day 3 · dusk" without the date, or (b) keep "(Feb 12)" and accept smaller text.
8. Money / hull later: (a) top-right under the clock, or (b) desktop bottom-left.
9. Desktop HUD grows on big screens: (a) yes, x1.5 at 1920x1080, or (b) fixed pixels.
10. Speed: (a) km/h only (m/s into the debug text), or (b) both lines.
11. Touch clock corner: (a) top-right under the buttons, left of the DOCK button, or (b) top-left under the minimap.

## 5. Pavel's answers (2026-11-16) and what they change

1. **a**: minimap TOP-LEFT on desktop and touch.
2. **b**: toasts AND prompts ("Hold to dock", "Slow down", "Arrived at") go on the **BOTTOM edge**, not the top. Desktop: a band centred at the bottom (the controls panel no longer sits there in play, see 4), clear of the speed readout in the bottom-right corner. Touch: a bottom band between the steer zone's left edge (safe.x + margin) and the speed readout / lever on the right; the touch prompt is still the button + ring (only reasons and toasts are text). Exception kept from Q331: on touch while a hub menu is open (the menu fills to the bottom) the toast stays in the TOP band (`toastInBand` / `bandGap`). Cinematic: the toast sits just above the bottom letterbox bar's caption area or in the top bar (pick whichever never overlaps the caption and the Skip hint; tested). Paused / map: today's rules.
3. **a**: a prompt stays while it applies; toasts fade as now.
4. **The controls panel is never shown outside a menu.** It is drawn only while paused (the pause menu) — never during play, docking scenes or debug play. The `showControls` setting / C / Triangle toggle in play no longer shows it in play (keep the pause-menu row "Controls panel" meaning "show the panel beside the pause menu", or remove it if it becomes meaningless — decide and document). Touch "?" callouts are a help mode the player turns on; keep them.
5. **a**: remove the top-right key hint line.
6. **a**: round minimap, radius 13 % of the height, up to 150 px (x k at 1080 p).
7. **No day count and no date; keep the phase**: the clock shows the time and the phase word (dawn / day / dusk / night), e.g. "08:03" + "dusk". On desktop and touch.
8. **a**: money / hull reserved top-right under the clock (desktop). On touch, put the reserved status rect under the clock in the top-left column (since the touch clock moved there, 11 b).
9. **a**: desktop HUD scales x k, k = clamp(min(W/1280, H/720), 1, 1.5).
10. **Knots only**: one speed readout in knots (kn = m/s x 1.94384), no km/h, no m/s line (m/s may go into the debug text).
11. **b**: touch clock TOP-LEFT under the minimap. Touch top-left column: Pause + minimap, then the clock (time + phase), then the waypoint line, then the scene line. Desktop keeps the clock top-right (1 a + R1).

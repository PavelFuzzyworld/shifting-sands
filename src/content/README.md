# src/content: player-facing text

All words the player reads live here, one file per area, as an id -> text map (placeholders `{name}` filled by a small helper). The code picks ids; the words are PLACEHOLDERS (Q304): Pavel rewrites every string before launch, so keep ids stable and put no text in the logic.

- `dock.ts`: the auto-dock hints and reasons (hold to dock, slow down, no clear way, too close to the piers, finish boarding first, the dock is in use), the dock-flow toasts.
- `dock.ts` also holds the touch interact button's five labels (ABOARD / DOCK / HOME / TRAIN / SHOUT: `touchLabel`).
- `shout.ts`: shouting at a village with no dock and the timber job (Q343): the hint, the shout menu's rows and status, the Load timber row, the toasts, and the dock-build scene's captions (Q347: `buildSay`, the mayor's line; `buildDone`).
- `scenes.ts`: what people say in the action scenes (Q347): the traveller taken aboard, the mayor's welcome home / the village whole again, the shout scene, the storekeeper loading timber, the docking welcome and farewell, the conductor, the trade-route line. Who speaks (mayor, storekeeper) is `src/sim/speakers.ts`; when is `src/main.ts` (startVig).
- `quests.ts`: the Quests menu (Q346): its title, the quest rows (load / bring timber, bring the lost home, find the lost), their notes, the status lines and the waypoint toasts. Which quests exist and where their waypoints go is `src/sim/quests.ts`.
- `about.ts`: the About panel (pause menu row About: heading, blurb, version line, credits, button labels, key hints), the "now playing" label, the music titles and composers (`TRACKS`, by file name in `public/assets/music/`) and the source link `SOURCE_URL`.
- `legend.ts`: the map legend's labels (one per mark and ground colour; the table of kinds stays in `src/sim/mapLegend.ts`) and the legend key's toasts.
- `people.ts`: the first names (female / male lists, picked by the character model's look) and surnames of the people who speak for a village, and the role titles (Mayor, Storekeeper). The choice of WHO speaks and which name they get is `src/sim/speakers.ts`.
- `trains.ts`: the train lock-on (Q312): the two trains' names (The Silver Express, The Ridge Freight), the hold hint and its reasons (match speed and heading, draw up alongside, busy, no room), the cinematic captions, the toast when the train pulls away, the train menu's rows (Trade, Talk, Passengers, Cargo, Undock) and status lines, The choice of ids is `src/sim/dockHint.ts` (trainHint) and `src/sim/trainMenu.ts`.

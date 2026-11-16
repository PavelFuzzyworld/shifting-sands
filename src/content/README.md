# src/content: player-facing text

All words the player reads live here, one file per area, as an id -> text map (placeholders `{name}` filled by a small helper). The code picks ids; the words are PLACEHOLDERS (Q304): Pavel rewrites every string before launch, so keep ids stable and put no text in the logic.

- `dock.ts`: the auto-dock hints and reasons (hold to dock, slow down, no clear way, too close to the piers, finish boarding first, the dock is in use), the dock-flow toasts.
- `legend.ts`: the map legend's labels (one per mark and ground colour; the table of kinds stays in `src/sim/mapLegend.ts`) and the legend key's toasts.
- `people.ts`: the first names (female / male lists, picked by the character model's look) and surnames of the people who speak for a village, and the role titles (Mayor, Storekeeper). The choice of WHO speaks and which name they get is `src/sim/speakers.ts`.

# Upgrades: what the player can buy (Q407)

The official description of everything coins buy in Shifting Sands. Decided with Pavel on 2026-11-17.

- **The numbers live in the code**: [`src/sim/upgrades.ts`](../src/sim/upgrades.ts) is the one table of ships, fittings and prices; the names are placeholder text in [`src/content/upgrades.ts`](../src/content/upgrades.ts) (Pavel rewrites them before launch, Q304).
- **The tables below are generated from that file.** Change a number there, then run `npm run docs:upgrades`; `test/upgrades.test.ts` fails while this page and the code disagree.
- **Q497 (2026-11-20):** the ships' real numbers (speed, hull, guns, work, seats, hold) are now `TUNING.tiers`; this file's `src/sim/upgrades.ts` table disagrees with them (seats, hold, no speeds) and is NOT updated yet: Q498 (the shipyard) merges the two into one.
- **Q783 (Pavel 2026-11-29: "ships cost money", "let's switch to the new costs"):** ships are bought at ANY dock's Harbor master for now (no shipyard yet). The prices are `TUNING.money.shipPrice` (Claude's placeholders), and the tables below read them from there. Rule 6 below is the new rule. See docs/gameplay.md, Switching ships.
- **Status**: design and table only. Nothing in the game reads the table yet: there is no shipyard page, no save, and the sailboat and sand ship in `src/sim/vessel.ts` still carry their own numbers. All prices are placeholders until trade goods (Q320) exist.

## The rules

1. **Coins buy ships and ship fittings, nothing else.** Restoring a village is done through quests and the story; it is never bought.
2. **Fittings are straight tracks.** Each fitting has levels 1, 2, 3 (some only 1, 2), bought in order. No branches, no slots.
3. **Each ship caps the levels that count** ("Fitting levels that count" below). The sailboat uses level 1 of everything, the small ship level 2, the medium and large ships level 3.
4. **Levels belong to the player, not the ship.** They move with you to every ship. On a ship the level that counts is the lower of the level you own and the ship's cap; levels above the cap are kept (dormant) and count again on a bigger ship. You may buy a level your ship cannot use yet.
5. **The shipyard is a village service.** It opens when the village is restored (condition tier restored or ultimate). Which ships it sells depends on the village's size; fitting level 3 is sold only in towns (L) and cities (XL).
6. **Changing ships** (Q783, Pavel 2026-11-29; it replaced the 2026-11-17 trade-in): you can buy any ship on sale, bigger **or smaller**, at its full price. There is no trade-in: every ship you buy stays yours, and switching back to a ship you own is free at any dock. The sailboat is free and always yours. Each ship you own keeps its own damage while it waits. If you lose a fight, only the ship you were sailing is destroyed. Fittings are never refunded, because they move with you. The change is refused when the people and loads aboard do not fit the new ship ("drop someone off first").
7. **Every ship docks at every village.** Only the huge steamers in traffic cannot: they anchor off and send boats (Q409). Steamers are never the player's (maybe in a post-game mode).

## People aboard

Q608 (Pavel, 2026-11-22: "a ship has room for people, and room for cargo. those are separate") replaced the earlier rule (a seat gave half help, the hold none); Pavel 2026-11-24 (Q657 S2) made a passenger's help none and gave a traveller in a Mate spot full help and a cut.

| Who | Where they ride | Their skill help |
|---|---|---|
| The captain (you) | the helm (a working spot of its own) | full |
| Rescued traveller in a Mate spot (Q636, Q657 S2) | a seat | counts in full, and takes a cut of every income |
| Hired hand (Q657 S3: a villager hired at the Inn) | a working spot (a Mate spot holds a traveller OR a hire; the hire stands at the spot, takes no seat of the hold's count) | full, and they take a cut |
| Passenger (anyone aboard not in a working spot) | a seat | none (Pavel 2026-11-24: "only working people count"), and no cut is taken |
| Lost traveller (found out in the sand, or waiting at an Inn) | a free seat; only when every seat is taken, the hold (one unit each, shared with lumber and goods) | none |

Crew and paying passengers must have a seat (Berths add seats); they never ride in the hold. Smuggling people in the hold is a later idea (Q408).

## Where the money comes from (planned)

Today the only income is: 40 for each traveller brought home (8 camps per world, so about 320 coins in all), 15 for the timber load a village builds a dock with, and a pirate's strongbox or wreck (30 / 20; 3 bands that never return, and the sailboat cannot fight). That cannot pay for the table below, so income that repeats has to come first:

| Source | Repeats | Pay (draft) | Needs |
|---|---|---|---|
| Trade goods (Q320): the main earner | yes | a crate costs about 20; sold blind about +2, sold where the news says it is wanted about +20 | hold |
| Paying passengers (Q321) | yes | about 15 a passenger a hop | seats |
| Village jobs (timber, crates) | while villages ask | 15-40 | hold |
| Bringing travellers home (Q280) | no, about 8 a world | 40 | a seat, or the hold when the seats are full |
| Pirates' loot and wrecks (Q376) | limited | 30 / 20 | guns |

**Timber rule (Pavel, 2026-11-17)**: a village buys timber only when it uses it to build a dock right away (selling it is the delivery). Loading stays free. This closes the loop where free timber, loaded at one dock and sold at the next, made 30 coins a hop forever while any timber job was open. Built (Q410): the hand-over row shows "+15 coins"; there is no other timber sale.

Expected earnings of an average player (about 4 paid hops in an in-game day of 8 real minutes):

| Ship | About this a day | Saving for the next ship |
|---|---|---|
| Sailboat | ~100 (+ ~80 from rescues while the camps last) | small ship (150): 1-2 days |
| Small ship | ~300 | medium ship (400): 1-2 days |
| Medium ship | ~500 | large ship (900): about 2 days |
| Large ship | ~800 | - |

## Pacing and how it is measured

Target: every ship and fitting bought in about **3 hours** of real play; with the story in between, the whole game about **6 hours** (`PACING` in the code). Two measurements (Pavel, 2026-11-17):

1. **Economy simulation** (to be built): a test plays a model average player on real world seeds (hop times from the real village distances and ship speeds, half the trades informed by news, buying the next upgrade as soon as it can). It counts real minutes, not in-game days (sleeping skips about 2 minutes of every night), and fails when buying everything falls outside the target band on any seed.
2. **Milestone log in the game** (to be built): the game counts real play time per world and stamps each milestone with it (the sailboat, each ship and fitting, each village restored, each story beat). It shows on a page of the Logbook and can go into the performance report email; nothing is sent by itself. Real play times are compared with the simulation and its average player is tuned until they agree.

## The tables

<!-- upgrades:tables:start (generated from src/sim/upgrades.ts: npm run docs:upgrades) -->
### Ships

| Ship | Price | Sold at (restored village, size) | Working spots | Seats | Hold | Guns per side | Fitting levels that count |
|---|---|---|---|---|---|---|---|
| Sailboat | given at the home village | never sold | 2 | 4 | 2 | none (no guns) | 1 |
| Small ship | 150 | M and larger | 2 | 6 | 4 | 1 | 2 |
| Medium ship | 400 | L and larger | 3 | 8 | 6 | 2 | 3 |
| Large ship | 900 | XL only | 4 | 12 | 8 | 3 | 3 |

### Fittings

| Fitting | Each level adds | Prices (level 1 / 2 / 3) |
|---|---|---|
| Hold | +1 hold | 40 / 100 / 250 |
| Berths | +2 seats | 60 / 150 / 300 |
| Rigging | +5 % top speed and acceleration | 50 / 120 / 300 |
| Keel and rudder | +8 % turn rate | 40 / 100 / 200 |
| Hull plating | +3 hull points | 60 / 150 / 350 |
| Crow's nest | +30 % sight | 50 / 120 / 250 |
| Lanterns | +25 % lantern reach | 30 / 80 |
| Crew cabin | +1 working spot | 100 / 250 |

### One-offs

| One-off | Unlocks | Price | Queue |
|---|---|---|---|
| Sand anchor and bunks | sleep anchored in the open desert | 150 | Q401 |
| Horn | drive big cats away from a herd | 60 | Q361 |

### Numbers

- There is no trade-in: every ship bought stays yours, and switching back to one you own is free (Q783).
- Fitting levels 3 and up are sold only at shipyards of size L and larger.
- A shipyard is open in villages of condition restored or ultimate.
- Skill help by who a person is (Q608): assigned to a working spot 100 % (takes a cut), a passenger 0 % (no cut; Q657 S2), a lost traveller 0 %.
- Everything together costs 4810 coins; target: all of it bought in 150-210 real minutes, the whole game about 360.
<!-- upgrades:tables:end -->

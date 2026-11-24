# Q597: ride a train with your boat, plan

Status: S1 BUILT 2026-11-22 (riding at the END). Pavel's request (2026-11-22, binding): "RIDE A TRAIN with your boat: attach your boat to the END of a train or INSERT it between other carriages, then ride along and view the world from that position (ties to the train lock-on Q312 / train menu, Q329 train = one entity, Q588 pirate train blockade)." Planned by the planner agent the same day; built on Claude's recommended defaults (section 2) until Pavel answers.

## 1. What the code already gives

- Trains never stop: they wander between whims at a `TUNING.trains.cruise` (14 m/s; since Q650 a train near a T4 slows to 10 m/s, held during a ride), the cars following the head's trail (`bodyPoint`). No stations, no end of the line.
- A blocked head in view sinks as a last resort, then respawns elsewhere: a ride can end against the player's will.
- The ship locks alongside a car (Q312, `src/sim/trainDock.ts`: approach -> locked = the train menu with the world frozen -> undocking); the ship's pose is the car's frame composed with a relative pose.
- Fights, offers, finds and the village dock flow are already off while the train flow holds the ship (`canMeet`, `shipKin`, `trainOn`).

## 2. Questions for Pavel (the default, built, in bold)

1. How to choose End or Insert? **A held Ride along row in the train menu; slice 2 adds a second screen: Behind this carriage / At the end / Back (beside the last car only At the end). No car numbers (Q329).** Slice 1 has only the end: Ride along couples there at once.
2. Is the world frozen during the ride? **No: it runs; only the train menu freezes it.**
3. Camera while riding? **The player's own orbit camera round the boat (stick, mouse drag, zoom); a short letterboxed scene only while coupling and leaving (Skip works).**
4. Controls while riding? **Steering and throttle do nothing; pause, map and Logbook work; HOLD Interact 2 s (the touch LEAVE button) to leave, with the ring and "Hold to leave <train>". The train menu is not reachable during the ride (leave, then come alongside again).**
5. Inserting (slice 2): **the cars behind drop back smoothly over 2.5 s to make a gap of the boat's length + carGap; the boat sits on the trail in line, roped like a car; when it leaves the gap closes the same way.**
6. Speed: **always the train's.**
7. The train sinks or jumps: **the ride ends at once, the boat left where it is at rest: "The train sank into the sand".**
8. Reload mid-ride: ANSWERED (Pavel 2026-11-22: "yes, a reload should put me back to riding in the same car"): **a reload puts the boat back in the train, riding at its end** (the run save keeps the train and the side; no coupling scene). See 14.
9. Pirates, fights, finds, docks during a ride: **none, a ride is safe** (Q588 later).
10. Cost: **free for now.**
11. (Claude, slice 1) Six rows at most: **Ride along took the place of the 'soon' Smuggle row**; Smuggle comes back when it is built. The menu now opens on Ride along.
12. (Claude, slice 1) The coupling starts beside the LAST car (the boat jumps there under a camera cut when locked further forward), not a trip along the whole train.
13. (review, slice 1) Walking away mid-ride: ANSWERED (Pavel 2026-11-22: "disable auto-pause for now"): **no auto-pause while riding** (main.ts `afkStill` says so outright).
14. (Pavel 2026-11-22, after trying it: "reloaded the page, resumed, and was no longer attached to the train. bug?") Does a reload keep you riding? ANSWERED yes (see 8): BUILT: `RunState.ride` (src/sim/runState.ts, `[train, side]`), main.ts `pendingRide` (kept until the boat is back in, so the start's own saves and its second world build do not drop it), `resumeRide` (src/sim/trainDock.ts, called by main.ts `enterSceneTrainDock`) puts the boat straight into the ride: no menu, no coupling scene, no world check; a train that is missing or sinking: the boat starts where the run left it, nothing said. The ride is carried over a rebuild only by `rebuildWorld` and cleared by Reset everything / New game. Check: `node tools/q597-reload.mjs`.
15. (Pavel 2026-11-22, while riding) A LOOK AROUND mode: hold Circle for a short time for cinematic first-person views from the train's cameras: queued as Q630: now being built, see `docs/look-around-plan.md` (slice 1, the boat and tug views, is built).

## 3. Slices

1. **S1 ride at the END** (DONE 2026-11-22): `Train.ride` (RideSlot, not saved), `trainCars` / `bodyLength` / `slotOffset` / `slotFrame` / `futureSlotFrame` / `slotLugs` (src/sim/trains.ts; the per-train frames, discs, colliders, poses and the other train's avoid circles see the slot; the trail is kept 40 m longer); trainDock phases `coupling` / `riding` / `uncoupling` (`beginCouple`, `beginUncouple`, `boatFit`, `trainRiding`), events coupleStart / coupled / leaveStart / leaveCancel / uncoupleStart / rideEnded; the train menu's Ride along row; main.ts `rideNow`, the camera (`kin` off while riding), the hold-to-leave prompt and the touch LEAVE button; the rope from the last car (src/render/trains.ts); scene `train-ride`; tests `test/trainRide.test.ts`; shots `node tools/screenshots.mjs train-ride`.
2. **S2 insert behind this carriage** (BACKLOG, Pavel 2026-11-22: "backlog it"; queued as Q638): the Ride screen (Behind this carriage / At the end / Back); the slot opens from 0 (`want` 1) and the coupling's side leg waits beside the gap until it is open; `doorOffset` per train (runners meet the shifted door car); both ropes.
3. **S3 polish:** a clunk and a rumble pulse on coupling, the train's rumble while riding; hide the touch throttle while riding (it does nothing).

## 4. Risks

- Every per-train caller must use `trainCars` / `bodyLength` (one missed caller and the colliders or the renderer disagree with the slot).
- The jump watch: the coupling's start is a declared relocation; the cars dropping back (S2) move under 14 m/s.
- `abortTrainDock(s, st)` and the scene change must clear the slot (no phantom gap).

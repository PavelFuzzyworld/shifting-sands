# Changelog

## Unreleased
- M1 (first slice): arcade ship physics (`sim/shipPhysics.ts`: sail polar with irons, five gears on L1/R1 or Left/Right Shift, slope drag, sideways slide in high gears, R2/Space brake), wind (`sim/wind.ts`), ship pitch/roll from the terrain, gear stack in the HUD, gear-shift rumble. All constants in `TUNING.ship`. Over a gear's top speed (after a downshift) the ship sheds speed at `maxDecel`, not instantly.
- M1 HUD: debug text hidden by default (I / Share toggles it), wind compass (blue arrow = where the wind blows, relative to the bow), gear stack and km/h. Pitch sign fixed (bow rises uphill). Test rumble moved from Space to H (Space is the brake). R2 is an analog brake. `window.__spike.sim()` debug hook added.
- Spike: wheel zoom scaled per notch, D-pad no longer overrides the left stick; zoom (D-pad up/down, -/=, wheel), default camera distance 40 m; Circle/X stops rumble (also on blur/tab hide); Triangle/R = 5 s test rumble; right stick vertical look inverted (TUNING.camera.invertY).
- M0: scaffold (LittleJS 1.29.1 3D + TypeScript + Vite + vitest), pure `src/sim` foundations (rng, clock, noise, terrain, tuning), asset copier with generated provenance, S0 spike scene.

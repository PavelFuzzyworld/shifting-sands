// Live tuning panel (LittleJS Tweakables plugin): sliders for a chosen subset of TUNING (tuningSpec.ts) while the game
// runs. Values survive reloads (the plugin saves them) and "Copy" puts the changed ones on the clipboard as lines like
// `ship_gearPower_1: 1.7,` (group_field_index; `ship_gearPower_1` is ship.gearPower[1]) to paste back to the agent.
// Shown with T, and only under `npm run dev`: the production build of LittleJS has no tweakables code at all.
import { keyWasPressed, setDebugTweakables, tweak, tweakButton, tweakDivider } from 'littlejsengine'
import { TUNE_SPECS, accessor, facadeName } from './tuningSpec.ts'

export const tuningEnabled = import.meta.env.DEV
let shown = false

/** Registers every spec with the panel. Call once, at the end of gameInit. */
export function registerTweakables(scenes: { name: string; go: () => void }[], rebuildTerrain: () => void /* terrain and village values both need the world rebuilt */): void {
  if (!tuningEnabled) return
  tweakDivider('scenes (also D-pad left / right)')
  for (const sc of scenes) tweakButton(`Scene: ${sc.name}`, sc.go)
  let group = ''
  for (const s of TUNE_SPECS) {
    if (s.group !== group) {
      group = s.group
      tweakDivider(group)
      // The terrain is built in chunks when they come into view, so a changed terrain value needs them rebuilt (and the world: villages, pads).
      if (group === 'terrain' || group === 'biome' || group === 'world' || group === 'village' || group === 'props' || group === 'traffic') tweakButton(`Rebuild terrain and world (${group})`, rebuildTerrain)
    }
    const a = accessor(s.key)
    // The plugin changes a field of an object by name; a tiny facade per value lets it reach array elements too.
    // Copy writes `${path}: ${value},` from the path, so the field is named after the key (ship_gearPower_1).
    const name = facadeName(s.key)
    const facade = {}
    Object.defineProperty(facade, name, { get: () => a.get(), set: (x: unknown) => a.set(x), enumerable: true })
    tweak(name, { object: facade, label: s.key, min: s.min, max: s.max, step: s.step })
  }
}

/** Call every frame: T shows or hides the panel. */
export function updateTweakables(): void {
  if (!tuningEnabled) return
  if (keyWasPressed('KeyT')) {
    shown = !shown
    setDebugTweakables(shown)
  }
}

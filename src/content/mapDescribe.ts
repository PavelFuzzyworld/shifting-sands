// What the world map's cursor is pointing at (Pavel, 2026-11-18: "let's not show a position, just a
// description of whatever the cursor is pointing at"); the rules are src/sim/mapDescribe.ts. {name} = a village's name.
// THE WORDS ARE IN src/content/text/en/mapDescribe.yaml (Q776).
import EN from './text/en.gen.ts'
export const DESCRIBE_TEXT: Record<'uncharted' | 'ship' | 'waypoint' | 'village' | 'rockVillage' | 'marina' | 'lighthouse' | 'forestPost' | 'find' | 'statue' | 'stranded' | 'trader' | 'pirate' | 'pirateBase' | 'pirateBaseRuin' | 'storm' | 'rim' | 'forest' | 'outcrop' | 'rift' | 'island-rock' | 'island-green' | 'island-wooded' | 'island-spires' | 'island-mesa' | 'dunes' | 'flats' | 'badlands' | 'green', string> = EN.mapDescribe
export type DescribeId = keyof typeof DESCRIBE_TEXT
export const describeText = (id: DescribeId, v: { name?: string } = {}): string => DESCRIBE_TEXT[id].replaceAll('{name}', v.name ?? '')

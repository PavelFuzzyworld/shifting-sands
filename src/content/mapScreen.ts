// The world map screen's own words (src/ui/map.ts), the lines under its cursor (src/sim/mapCursor.ts), the waypoint line on the play screen (src/sim/waypoint.ts) and the legend's page counter (Q779).
// THE WORDS ARE IN src/content/text/en/mapScreen.yaml (Q776); this file holds the ids and the fill helpers. The title of the screen is the pause menu's World map row (`PAUSE_ROW_TEXT.worldMap`).
import EN from './text/en.gen.ts'

const fill = (s: string, v: Record<string, string | number>): string => s.replace(/\{(\w+)\}/g, (m, k: string) => (v[k] !== undefined ? String(v[k]) : m))
export const MAP_STATS_TEXT: Record<'wide' | 'explored' | 'villages' | 'short', string> = EN.mapScreen.stats
export const statsText = (id: keyof typeof MAP_STATS_TEXT, v: { pct: number; found: number; n: number }): string => fill(MAP_STATS_TEXT[id], v)
export const MAP_READOUT_TEXT: Record<'atShip' | 'fromShip' | 'nearVillage' | 'waypoint', string> = EN.mapScreen.readout
export const readoutText = (id: keyof typeof MAP_READOUT_TEXT, v: { distance?: string; direction?: string; village?: string } = {}): string => fill(MAP_READOUT_TEXT[id], v)
export const waypointHintText = (distance: string, direction: string): string => fill(EN.mapScreen.waypointHint, { distance, direction })
export const legendPageText = (title: string, page: number, pages: number): string => fill(EN.mapScreen.legendPage, { title, page, pages })

// The map legend's labels (one per mark / ground colour) and the toasts of the legend key (Q304).
// THE WORDS ARE IN src/content/text/en/legend.yaml (Q776). The table of kinds (which row exists, where it is drawn, its colour) stays in src/sim/mapLegend.ts.
import EN from './text/en.gen.ts'
import type { GroundKind, MarkKind } from '../sim/mapLegend.ts'

export const LEGEND_TEXT: Record<MarkKind | GroundKind, string> = EN.legend.legend

/** The ground colours' short names, written beside a swatch in the legend's compact block (the full wording above is the entry's label). */
export const GROUND_SHORT: Record<GroundKind, string> = EN.legend.groundShort
/** The legend heading and the ground block's sub-heading (the legend shows the marks and the ground colours together). */
export const LEGEND_HEADING: Record<'title' | 'ground', string> = EN.legend.heading

/** The toast when the legend key (Triangle / L / the LEGEND button) shows or hides it. */
export const LEGEND_TOAST: Record<'on' | 'off', string> = EN.legend.toast

/** Q717 (Pavel 2026-11-27): the compass strip's letters, in the order of the eight compass points. The usual abbreviations. */
export const COMPASS_TEXT: Record<'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw', string> = EN.legend.compass

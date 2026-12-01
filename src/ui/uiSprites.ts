// The UI toolkit's images (Q296): Kenney UI Pack RPG Expansion (public/assets/ui-rpg/) and Kenney UI Pack (public/assets/ui-kit/), both CC0.
// Loaded as engine textures AFTER the input glyphs (so glyphTexture indices do not change): the texture index of a sprite id is GLYPH_IDS.length + the place of its image file in UI_PATHS (ids that use the same file share one texture).
// `slice` = nine-slice insets [left, top, right, bottom] in source pixels; `three` = three-slice insets [left, right] (a horizontal bar: the height stays). Insets are tuned by screenshot.
import { portraitPath } from '../sim/speakers.ts'
import { GLYPH_IDS } from './glyphs.ts'

export interface UiSprite {
  path: string
  w: number
  h: number
  slice?: [number, number, number, number]
  three?: [number, number]
}

const rpg = (f: string, w: number, h: number, extra: Partial<UiSprite> = {}): UiSprite => ({ path: `ui-rpg/${f}.png`, w, h, ...extra })
const kit = (f: string, w: number, h: number, extra: Partial<UiSprite> = {}): UiSprite => ({ path: `ui-kit/${f}.png`, w, h, ...extra })

export const SPRITES: Record<string, UiSprite> = {
  // RPG Expansion theme
  'rpg.panel': rpg('panel_brown', 100, 100, { slice: [20, 20, 20, 20] }),
  'rpg.inset': rpg('panelInset_beige', 93, 94, { slice: [18, 18, 18, 18] }),
  'rpg.insetDark': rpg('panelInset_brown', 93, 94, { slice: [18, 18, 18, 18] }),
  'rpg.row': rpg('buttonLong_brown', 190, 49, { three: [20, 20] }),
  'rpg.rowFocus': rpg('buttonLong_beige', 190, 49, { three: [20, 20] }),
  'rpg.rowPressed': rpg('buttonLong_brown_pressed', 190, 45, { three: [20, 20] }),
  'rpg.rowOff': rpg('buttonLong_grey', 190, 49, { three: [20, 20] }),
  'rpg.square': rpg('buttonSquare_brown', 45, 49),
  'rpg.squareFocus': rpg('buttonSquare_beige', 45, 49),
  'rpg.squarePressed': rpg('buttonSquare_brown_pressed', 45, 45),
  'rpg.round': rpg('buttonRound_brown', 35, 38),
  'rpg.pointer': rpg('arrowBeige_right', 22, 21),
  'rpg.close': rpg('iconCross_beige', 16, 15),
  'rpg.cross': rpg('iconCross_brown', 16, 15),
  'rpg.check': rpg('iconCheck_bronze', 16, 15),
  'rpg.dot': rpg('iconCircle_brown', 17, 17),
  'rpg.cursor': rpg('cursorSword_gold', 34, 37),
  'rpg.barBackL': rpg('barBack_horizontalLeft', 9, 18),
  'rpg.barBackM': rpg('barBack_horizontalMid', 18, 18),
  'rpg.barBackR': rpg('barBack_horizontalRight', 9, 18),
  'rpg.barRedL': rpg('barRed_horizontalLeft', 9, 18),
  'rpg.barRedM': rpg('barRed_horizontalMid', 18, 18),
  'rpg.barRedR': rpg('barRed_horizontalRight', 9, 18),
  'rpg.barGreenL': rpg('barGreen_horizontalLeft', 9, 18),
  'rpg.barGreenM': rpg('barGreen_horizontalMid', 18, 18),
  'rpg.barGreenR': rpg('barGreen_horizontalRight', 9, 18),
  'rpg.barYellowL': rpg('barYellow_horizontalLeft', 9, 18),
  'rpg.barYellowM': rpg('barYellow_horizontalMid', 18, 18),
  'rpg.barYellowR': rpg('barYellow_horizontalRight', 9, 18),
  // Kenney UI Pack theme (flat, rounded)
  'kit.panel': kit('extra-input_rectangle', 192, 64, { slice: [16, 16, 16, 16] }),
  'kit.inset': kit('extra-input_rectangle', 192, 64, { slice: [16, 16, 16, 16] }),
  'kit.row': kit('yellow-button_rectangle_depth_flat', 192, 64, { slice: [16, 16, 16, 20] }),
  'kit.rowFocus': kit('yellow-button_rectangle_depth_flat', 192, 64, { slice: [16, 16, 16, 20] }),
  'kit.rowPressed': kit('red-button_rectangle_depth_flat', 192, 64, { slice: [16, 16, 16, 20] }),
  'kit.rowOff': kit('grey-button_square_depth_flat', 64, 64, { slice: [16, 16, 16, 20] }),
  'kit.arrowW': kit('grey-arrow_basic_w_small', 24, 24),
  'kit.arrowE': kit('grey-arrow_basic_e_small', 24, 24),
  'kit.arrowN': kit('grey-arrow_basic_n_small', 24, 24), // (Q627: the scroll markers' arrows)
  'kit.arrowS': kit('grey-arrow_basic_s_small', 24, 24),
  'kit.checkOn': kit('yellow-check_square_color_checkmark', 32, 32),
  'kit.checkOff': kit('grey-check_square_grey', 32, 32),
  'kit.slider': kit('grey-slide_horizontal_grey', 96, 16, { three: [8, 8] }),
  'kit.sliderFill': kit('yellow-slide_horizontal_color', 96, 16, { three: [8, 8] }),
  'kit.handle': kit('yellow-slide_hangle', 24, 32), // the pentagon handle (Q527)
  'kit.dot': kit('grey-slide_horizontal_grey_section', 16, 16), // a stepped slider's steps ahead of the handle, and those it has passed
  'kit.dotOn': kit('yellow-slide_horizontal_color_section', 16, 16),
  'kit.divider': kit('extra-divider', 64, 4),
  // Q412: the coin icon (Kenney New Platformer Pack hud_coin, CC0), drawn in text in place of the word "coins" (src/ui/kit.ts drawUiText)
  'icon.coin': { path: 'ui-icons/coin.png', w: 64, h: 64 },
  // Q493: the lumber icon (Kenney board-game icons resource_lumber, CC0; white, tinted with the text's colour), drawn in text in place of the word "lumber"
  'icon.lumber': { path: 'ui-icons/lumber.png', w: 128, h: 128 },
}
// (The speaker portraits (Q327) are NOT here: each is its own 1120x800 atlas, ~3.6 MB of texture, and only one shows at a time: src/ui/portrait.ts loads the one it needs on demand.)

export const UI_IDS: string[] = Object.keys(SPRITES)
/** The distinct image files in UI_IDS order of first use (two sprite ids that cut different parts of one image, or the same one, share its texture). */
export const UI_PATHS: string[] = [...new Set(UI_IDS.map((id) => SPRITES[id]!.path))]
/** The URL of a speaker's portrait atlas (public/assets/portraits/<model>.png; loaded on demand by src/ui/portrait.ts, not by engineInit). */
export const portraitUrl = (base: string, model: string): string => `${base}assets/${portraitPath(model)}`
/** Image URLs for engineInit, in UI_PATHS order (pass them after glyphUrls). */
export const uiSpriteUrls = (base: string): string[] => UI_PATHS.map((p) => `${base}assets/${p}`)
export const uiTexture = (id: string): number => { const sp = SPRITES[id], i = sp ? UI_PATHS.indexOf(sp.path) : -1; return i < 0 ? -1 : GLYPH_IDS.length + i }

// THE WORDS ARE IN src/content/text/en/photos.yaml (Q776): the Logbook's Photos tab (the pictures Harold's camera took) (Q660 S1c).
// `{n}` = how many photos. Keep the lines short: a 667 px wide phone shows two columns of rows.
import EN from './text/en.gen.ts'
export type PhotoTextId = 'title' | 'none' | 'loading' | 'back' | 'statusNone' | 'statusCount' | 'statusOne' | 'statusNoStore' | 'noPicture' | 'near' | 'shortNear' | 'view' | 'viewNone' | 'shortView' | 'notKept' | 'rollFull' | 'delete' | 'deleteNote' | 'holdDelete' | 'retakeTitle' | 'retakeOld' | 'retakeNew' | 'keepNew' | 'keepOld' | 'retakeFoot'
export const PHOTO_TEXT: Record<PhotoTextId, string> = EN.photos.photo
/** The kinds of thing as they read in a short label ('Lighthouse · Saltwick'), by the subject key's prefix. */
export const PHOTO_SHORT: Record<string, string> = EN.photos.photoShort
export const photoText = (id: PhotoTextId, v: { n?: number; what?: string; village?: string } = {}): string => PHOTO_TEXT[id].replaceAll('{n}', String(v.n ?? 0)).replaceAll('{what}', v.what ?? '').replaceAll('{village}', v.village ?? '')

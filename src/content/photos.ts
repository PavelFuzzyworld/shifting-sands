// PLACEHOLDER TEXT (Q304, Q660 S1c): the Logbook's Photos tab (the pictures the Photographer's camera took). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` = how many photos. Keep the lines short: a 667 px wide phone shows two columns of rows.
export type PhotoTextId = 'title' | 'none' | 'loading' | 'close' | 'back' | 'statusNone' | 'statusCount' | 'statusOne' | 'statusNoStore' | 'noPicture' | 'near' | 'shortNear' | 'view' | 'viewNone' | 'shortView' | 'notKept'
export const PHOTO_TEXT: Record<PhotoTextId, string> = {
  title: 'Photos',
  none: 'No photos yet',
  loading: 'Looking through the photos...',
  close: 'Close',
  back: 'Back to the photos',
  statusNone: 'Photos you take with a Photographer working aboard appear here.',
  statusCount: '{n} photos, the newest first',
  statusOne: '1 photo',
  statusNoStore: 'This browser cannot keep photos',
  noPicture: 'The picture could not be shown',
  shortNear: '{what} · {village}', // ... and its short form for a half-width row on a phone (no article, no 'near')
  view: 'A view near {village}', // Q678: a FREE photo (nothing centred): the village nearest where the crosshair points
  notKept: "This photo can't be kept", // the shutter's notice when the browser has no place to keep photos (the Photos tab says the same)
  viewNone: 'A view', // ... in a world with no village
  shortView: 'View · {village}', // ... and its short form for a half-width row on a phone
  near: '{what} near {village}', // the stored name of a photo of a thing (not a village): what tells two of a kind apart in the list
}
/** The kinds of thing as they read in a short label ('Lighthouse · Saltwick'), by the subject key's prefix. */
export const PHOTO_SHORT: Record<string, string> = { pirate: 'Pirate ship', lh: 'Lighthouse', train: 'Train', ship: 'Trade ship', herd: 'Herd', pet: 'Cat' }
export const photoText = (id: PhotoTextId, v: { n?: number; what?: string; village?: string } = {}): string => PHOTO_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{what}', v.what ?? '').replace('{village}', v.village ?? '')

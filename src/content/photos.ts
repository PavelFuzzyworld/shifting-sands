// PLACEHOLDER TEXT (Q304, Q660 S1c): the Logbook's Photos tab (the pictures Harold's camera took). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` = how many photos. Keep the lines short: a 667 px wide phone shows two columns of rows.
export type PhotoTextId = 'title' | 'none' | 'loading' | 'back' | 'statusNone' | 'statusCount' | 'statusOne' | 'statusNoStore' | 'noPicture' | 'near' | 'shortNear' | 'view' | 'viewNone' | 'shortView' | 'notKept' | 'rollFull' | 'delete' | 'deleteNote' | 'holdDelete' | 'retakeTitle' | 'retakeOld' | 'retakeNew' | 'keepNew' | 'keepOld' | 'retakeFoot'
export const PHOTO_TEXT: Record<PhotoTextId, string> = {
  title: 'Photos',
  none: 'No photos yet',
  loading: 'Looking through the photos...',
  back: 'Back to the photos',
  statusNone: 'Photos you take through the spyglass appear here.',
  statusCount: '{n} photos, the newest first',
  statusOne: '1 photo',
  statusNoStore: 'This browser cannot keep photos',
  noPicture: 'The picture could not be shown',
  shortNear: '{what} · {village}', // ... and its short form for a half-width row on a phone (no article, no 'near')
  view: 'A view near {village}', // Q678: a FREE photo (nothing centred): the village nearest where the crosshair points
  notKept: "This photo can't be kept", // the shutter's notice when the browser has no place to keep photos (the Photos tab says the same)
  rollFull: 'The roll is full: delete a photo in the Logbook', // Q676: the notice when the shutter refuses a free photo (30 on the roll)
  delete: 'Delete this photo', // Q676: an opened photo's held row (Photos tab)
  deleteNote: 'hold',
  holdDelete: 'delete', // ... and the keyboard / pad footer's word for the hold
  retakeTitle: 'Keep which photo?', // Q674: a second photo of a subject that has one: the panel's title (the subject's name is its status line)
  retakeOld: 'Old',
  retakeNew: 'New',
  keepNew: 'Keep the new one',
  keepOld: 'Keep the old one',
  retakeFoot: 'keep the old one', // the footer's word for Circle / Esc on that panel
  viewNone: 'A view', // ... in a world with no village
  shortView: 'View · {village}', // ... and its short form for a half-width row on a phone
  near: '{what} near {village}', // the stored name of a photo of a thing (not a village): what tells two of a kind apart in the list
}
/** The kinds of thing as they read in a short label ('Lighthouse · Saltwick'), by the subject key's prefix. */
export const PHOTO_SHORT: Record<string, string> = { pirate: 'Pirate ship', 'pirate:small': 'Small pirate', 'pirate:medium': 'Medium pirate', 'pirate:large': 'Large pirate', lh: 'Lighthouse', train: 'Train', ship: 'Trade ship', herd: 'Herd', pet: 'House cat', edith: 'Statue', ghost: 'Ghost ship', bigcat: 'Big cats', sandfish: 'Sand fish' } // (Q342: the new subjects)
export const photoText = (id: PhotoTextId, v: { n?: number; what?: string; village?: string } = {}): string => PHOTO_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{what}', v.what ?? '').replace('{village}', v.village ?? '')

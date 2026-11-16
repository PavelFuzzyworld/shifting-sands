// The menu font (Q296): Kenney Future (CC0, Kenney UI Pack), used for the menus only (the HUD keeps the engine's default). Loaded as a FontFace in gameInit;
// until it has loaded (or if it fails) uiFont() says 'arial' so menu text is never missing.
let loaded = false

/** Starts loading the font; resolves when it is usable (never rejects: a failure leaves the fallback in place). */
export async function loadUiFont(base: string): Promise<void> {
  try {
    const face = new FontFace('KenneyFuture', `url("${encodeURI(`${base}assets/fonts/Kenney Future.ttf`)}")`)
    await face.load()
    document.fonts.add(face)
    loaded = true
  } catch { /* the fallback font stays */ }
}

/** The font family for menu text. */
export const uiFont = (): string => (loaded ? 'KenneyFuture' : 'arial')

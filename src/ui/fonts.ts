// The menu font. Since 2026-11-16 (Pavel: "the all-caps menus are hard to read, please update everything to use standard casing") the menus use the
// device's own UI font (San Francisco on Apple devices, Segoe UI on Windows, Roboto on Android): it has lower case, it is made for reading on that
// screen, and nothing has to be shipped or licensed. Kenney Future (Q296), the font before, has capitals only and is no longer used or shipped.

/** The font family for menu text. */
export const uiFont = (): string => 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

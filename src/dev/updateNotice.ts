// Dev server only (Pavel, 2026-11-20: "the constant reloads of the page make testing impossible while agents code"): the dev server no longer reloads the page when a
// source file changes (the `hold-reloads` plugin in vite.config.ts swallows the update and sends 'shift:update-ready' instead). This module shows a small banner
// "New version ready"; the page reloads only when the player chooses it: a click / tap on the banner, or the pause menu's Game tab row "Reload page to pick up new
// changes" (Q490, Pavel: no pad shortcut; the row is the controller route, and it reads "new version ready" once `updateReady()`). A published build has no
// `import.meta.hot`: none of this runs there (the row is dev only too).
// (A restart of the dev server itself, e.g. after an edit of vite.config.ts or package.json, still reloads the page: Vite's client does that on reconnect.)

const changed = new Set<string>()

/** Has a source file changed since the page loaded (dev server only; always false in a published build)? */
export const updateReady = (): boolean => changed.size > 0

/** How long ago the page was (re)loaded, short: "40 s", "12 min", "2 h 5 min" (Q495). `ms` = performance.now(), the time since this page's navigation. */
export function loadedAgo(ms: number): string {
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}
/** What the banner and the pause menu's Reload row say (Q495, Pavel: the row should show "the same information as the green banner, like how many files changed, or how long it has been since a reload"): "3 files changed, loaded 12 min ago"; `compact`: "3 files, 12 min ago". */
export function updateSummary(compact = false, ms = performance.now()): string {
  const n = changed.size, files = `${n} file${n === 1 ? '' : 's'}`
  return compact ? `${files}, ${loadedAgo(ms)} ago` : `${files} changed, loaded ${loadedAgo(ms)} ago`
}

function showBanner(files: string[]): void {
  let el = document.getElementById('shift-update-ready')
  if (!el) {
    el = document.createElement('button')
    el.id = 'shift-update-ready'
    el.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;padding:8px 14px;font:600 14px system-ui,sans-serif;color:#fff;background:rgba(30,90,40,0.92);border:2px solid #9be29b;border-radius:8px;cursor:pointer;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,0.4)'
    el.addEventListener('click', () => location.reload())
    el.addEventListener('pointerdown', (e) => e.stopPropagation()) // (the game must not read the tap as a steering touch)
    document.body.appendChild(el)
    setInterval(() => showBanner([...changed]), 5000) // (the "loaded ... ago" part keeps up)
  }
  el.textContent = `New version ready (${updateSummary()}): click here, or Pause menu > Reload page`
  el.title = files.join('\n')
}

if (import.meta.hot) {
  import.meta.hot.on('shift:update-ready', (data: { file: string }) => { changed.add(data.file); showBanner([...changed]) })
}

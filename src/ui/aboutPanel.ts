// The About panel (Pavel, 2026-11-16: "an info button that can provide information about the game, specify the version, and link to the repo"): a DOM overlay over the
// paused game, opened from the pause menu's About row, built like the performance report panel (src/ui/perfPanel.ts) and sharing its input mode ('report' in
// src/input/controlMode.ts): Cross = open the source link, Circle = close; Enter / Esc / Backspace from its own keydown handler (a real user gesture); a tap or click on
// its buttons. All words: src/content/about.ts.
import { ABOUT_TEXT, SOURCE_URL, fillAbout } from '../content/about.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { stopPanelEvents } from './perfPanel.ts'

export interface AboutPanel {
  open(family: PadFamily | null, touch: boolean): void
  hide(): void
  isOpen(): boolean
  /** True once after the player asked to close it (Close button, Esc / Backspace); the game hides it on its next update, so the same press does not reach the menu. */
  takeClose(): boolean
  /** Opens the source link (Cross on the pad: may not count as a gesture, the panel then says to tap or click it). */
  openSource(fromPad?: boolean): void
  root: HTMLElement
}

/** The version line: package version, build (git sha) and its date. */
export const versionLine = (version: string, build: string, date: string): string => fillAbout(ABOUT_TEXT.version, { version, build, date })
const padNames = (f: PadFamily): { cross: string; circle: string } => (f === 'playstation' ? { cross: 'Cross', circle: 'Circle' } : f === 'xbox' ? { cross: 'A', circle: 'B' } : { cross: 'B', circle: 'A' })

const CSS = `
#about-panel{position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:rgba(5,7,12,.82);font:14px/1.4 system-ui,sans-serif;color:#f2f2f2;touch-action:pan-y}
#about-panel.open{display:flex}
#about-panel .box{width:min(560px,94vw);max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:16px;background:#10141c;border:1px solid #3a4558;border-radius:10px;box-sizing:border-box;-webkit-overflow-scrolling:touch}
#about-panel h2{margin:0;font-size:22px}
#about-panel h3{margin:6px 0 0;font-size:14px;color:#ffcc40}
#about-panel p{margin:0;font-size:13.5px;color:#d8dee8}
#about-panel .ver{font:12.5px ui-monospace,Menlo,monospace;color:#9fb0c8}
#about-panel ul{margin:0;padding-left:18px;font-size:12.5px;color:#c8d0dc}
#about-panel .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
#about-panel .btn{flex:1 1 140px;min-height:44px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:0 12px;font:600 15px system-ui,sans-serif;color:#10141c;background:#ffcc40;border:0;border-radius:8px;text-decoration:none;cursor:pointer}
#about-panel .btn.sec{background:#2b3548;color:#f2f2f2}
#about-panel .status{min-height:1.2em;color:#ffd77a;font-size:12.5px}
#about-panel .keys{color:#8f9bb0;font-size:12.5px}
`

export function createAboutPanel(version: string, build: string, date: string): AboutPanel {
  const T = ABOUT_TEXT
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style)
  const root = document.createElement('div'); root.id = 'about-panel'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', T.heading)
  const box = document.createElement('div'); box.className = 'box'
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string, cls = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e }
  const ul = document.createElement('ul'); for (const c of T.credits) ul.appendChild(el('li', c))
  const link = el('a', T.source, 'btn'); link.href = SOURCE_URL; link.target = '_blank'; link.rel = 'noopener'
  const closeBtn = el('button', T.close, 'btn sec'); closeBtn.type = 'button'
  const row = document.createElement('div'); row.className = 'row'; row.append(link, closeBtn)
  const url = el('p', SOURCE_URL, 'ver')
  const status = el('p', '', 'status'), keys = el('p', '', 'keys')
  box.append(el('h2', T.heading), el('p', T.blurb), el('p', versionLine(version, build, date), 'ver'), el('h3', T.creditsHeading), ul, row, url, status, keys)
  root.appendChild(box); document.body.appendChild(root)

  let open = false, closeAsked = false, openedAt = 0
  const fresh = (): boolean => performance.now() - openedAt < 350 // (the click a touch browser synthesises after the tap that opened the panel must not hit a button under the finger)
  stopPanelEvents(root) // (modal: taps never reach the game's touch layer)
  closeBtn.addEventListener('click', () => { if (!fresh()) closeAsked = true })
  link.addEventListener('click', (e) => { if (fresh() && e.isTrusted) e.preventDefault() })
  window.addEventListener('keydown', (e) => {
    if (!open) return
    if (e.repeat) { if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); return }
    const k = e.code
    if (k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); e.stopPropagation(); link.click() }
    else if (k === 'Backspace' || k === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAsked = true }
    else if (!(e.ctrlKey || e.metaKey)) e.stopPropagation()
  }, true)

  return {
    root,
    open(family, touch) {
      status.textContent = ''
      keys.textContent = touch ? '' : family ? fillAbout(T.keysPad, padNames(family)) : T.keysKeyboard
      keys.style.display = touch ? 'none' : ''
      closeAsked = false; open = true; openedAt = performance.now()
      root.classList.add('open')
    },
    hide() { open = false; closeAsked = false; root.classList.remove('open') },
    isOpen: () => open,
    takeClose() { const c = closeAsked; closeAsked = false; return c },
    openSource(fromPad = false) { link.click(); if (fromPad) status.textContent = T.padNote },
  }
}

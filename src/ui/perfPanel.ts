// The performance report panel (Q294 slice C): a DOM overlay over the paused game that shows the whole report text and offers three real buttons: a mailto: link
// ('Email report'), 'Copy report' and 'Close'. A tap, click or key press on them is a real user gesture, which is what lets the browser open the mail app and the
// clipboard accept the text. NOTHING is ever sent by the game: the player reads the exact text and chooses. The pad's Cross / Square / Circle and the keyboard's Enter / C /
// Backspace (Esc) do the same (src/input/controlMode.ts mode 'report'); a pad press is not always counted as a user gesture, so the panel says what to do then.
import { reportFooter, reportPadFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { mailtoFor } from '../sim/perfReport.ts'

export interface PerfPanel {
  /** Shows the panel with this report text; `family` = the pad's family (null = keyboard / touch). */
  open(text: string, family: PadFamily | null, touch: boolean): void
  /** Hides it now. */
  hide(): void
  isOpen(): boolean
  /** True once after the player asked to close it (Close button, Backspace / Esc); the game then hides it on its next update, so the same key press does not reach the menu behind it. */
  takeClose(): boolean
  /** Email report (clicks the link) / Copy report; from the pad or a key. `fromPad` = no user gesture: the panel then says to tap or click the link if nothing opened. */
  email(fromPad?: boolean): void
  copy(fromPad?: boolean): void
  /** For tests and screenshots. */
  root: HTMLElement
}

/** The pointer and touch events the panel keeps away from the game's window / document listeners (the panel is modal). Touch events get stopPropagation ONLY: src/input/touchDom.ts
 *  preventDefaults touchstart / touchmove on the document, which would stop a button's click and the report text's native scrolling if they reached it. */
export const PANEL_STOP_EVENTS: readonly string[] = ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel']
export function stopPanelEvents(el: { addEventListener(type: string, fn: (e: { stopPropagation(): void }) => void): void }): void {
  for (const ev of PANEL_STOP_EVENTS) el.addEventListener(ev, (e) => e.stopPropagation())
}

/** Copies text: navigator.clipboard when allowed, else a hidden textarea and execCommand('copy'); resolves to whether it worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true }
  } catch { /* fall through to the textarea */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;left:-1000px;top:0;opacity:0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch { return false }
}

const INTRO = 'This is exactly what would be sent. The game sends nothing by itself: tap Email report to open your mail app with this text, or copy it.'
const INTRO_TRUNCATED = 'The game sends nothing by itself. The email carries a shortened version of this report (a mail link has a size limit): use Copy report for the full text and paste it into an email.'
const CSS = `
#perf-panel{position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:rgba(5,7,12,.82);font:14px/1.35 system-ui,sans-serif;color:#f2f2f2;touch-action:pan-y;-webkit-user-select:text;user-select:text}
#perf-panel.open{display:flex}
#perf-panel .box{width:min(720px,96vw);max-height:96vh;display:flex;flex-direction:column;gap:8px;padding:12px;background:#10141c;border:1px solid #3a4558;border-radius:10px;box-sizing:border-box}
#perf-panel h2{margin:0;font-size:16px}
#perf-panel p{margin:0;font-size:12.5px;color:#c8d0dc}
#perf-panel pre{margin:0;flex:1 1 auto;min-height:60px;overflow:auto;white-space:pre-wrap;word-break:break-word;font:11.5px/1.35 ui-monospace,Menlo,monospace;background:#070a10;border:1px solid #2a3342;border-radius:6px;padding:8px;-webkit-overflow-scrolling:touch}
#perf-panel .row{display:flex;flex-wrap:wrap;gap:8px}
#perf-panel .btn{flex:1 1 140px;min-height:44px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding:0 12px;font:600 15px system-ui,sans-serif;color:#10141c;background:#ffcc40;border:0;border-radius:8px;text-decoration:none;cursor:pointer}
#perf-panel .btn.sec{background:#2b3548;color:#f2f2f2}
#perf-panel .status{min-height:1.35em;color:#ffd77a}
#perf-panel .keys{color:#8f9bb0}
`

export function createPerfPanel(): PerfPanel {
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)
  const root = document.createElement('div')
  root.id = 'perf-panel'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Performance report')
  const box = document.createElement('div'); box.className = 'box'
  const h = document.createElement('h2'); h.textContent = 'Performance report'
  const intro = document.createElement('p'); intro.textContent = INTRO
  const pre = document.createElement('pre'); pre.tabIndex = 0
  const row = document.createElement('div'); row.className = 'row'
  const link = document.createElement('a'); link.className = 'btn'; link.textContent = 'Email report'; link.href = 'mailto:'; link.target = '_blank'; link.rel = 'noopener'
  const copyBtn = document.createElement('button'); copyBtn.className = 'btn sec'; copyBtn.type = 'button'; copyBtn.textContent = 'Copy report'
  const closeBtn = document.createElement('button'); closeBtn.className = 'btn sec'; closeBtn.type = 'button'; closeBtn.textContent = 'Close'
  row.append(link, copyBtn, closeBtn)
  const status = document.createElement('p'); status.className = 'status'
  const keys = document.createElement('p'); keys.className = 'keys'
  box.append(h, intro, pre, row, status, keys)
  root.appendChild(box)
  document.body.appendChild(root)

  let open = false, closeAsked = false, text = ''
  const say = (m: string): void => { status.textContent = m }
  const doCopy = async (): Promise<void> => { say((await copyText(text)) ? 'Copied. Paste it into an email or a message.' : 'Copy was blocked: select the text above and copy it by hand.') }
  // Taps and clicks on the panel never reach the game's touch layer or key reader (the window listeners): the panel is modal.
  stopPanelEvents(root)
  copyBtn.addEventListener('click', () => { void doCopy() })
  closeBtn.addEventListener('click', () => { closeAsked = true })
  link.addEventListener('click', () => say('Opening your mail app. If nothing opens, copy the report and paste it into an email.'))
  window.addEventListener('keydown', (e) => {
    if (!open) return
    if (e.repeat) { if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); return } // a held key repeats: one press = one action
    const k = e.code
    if (k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); e.stopPropagation(); link.click() }
    else if (k === 'KeyC' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); void doCopy() }
    else if (k === 'Backspace' || k === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAsked = true }
    else if (!(e.ctrlKey || e.metaKey)) e.stopPropagation() // keep the game's other keys out while it is open (Ctrl / Cmd C still copies a selection)
  }, true)

  return {
    root,
    open(report, family, touch) {
      text = report
      pre.textContent = report
      pre.scrollTop = 0
      const mail = mailtoFor(report)
      link.href = mail.url
      intro.textContent = mail.truncated ? INTRO_TRUNCATED : INTRO
      say('')
      keys.textContent = touch ? '' : family ? reportPadFooter(family) : reportFooter()
      keys.style.display = touch ? 'none' : ''
      closeAsked = false
      open = true
      root.classList.add('open')
    },
    hide() { open = false; closeAsked = false; root.classList.remove('open') },
    isOpen: () => open,
    takeClose() { const c = closeAsked; closeAsked = false; return c },
    email(fromPad = false) {
      link.click()
      if (fromPad) say('Opening your mail app. If nothing opens (a pad press may not count), tap or click the Email report link.')
    },
    copy(fromPad = false) {
      void doCopy().then(() => { if (fromPad && status.textContent?.startsWith('Copy was blocked')) say('Copy was blocked by the browser. Tap or click Copy report.') })
    },
  }
}

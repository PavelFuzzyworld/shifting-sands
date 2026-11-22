// Q609 (Pavel 2026-11-22): `?restore=<stem>` (LOCAL RUNS ONLY): loads the saves of screenshots/inbox/<stem>.json (a "send to Claude" drop) into this page's storage and
// opens the address the picture was taken at, so Claude (or Pavel) can see exactly that situation. src/main.ts imports this module FIRST, before anything reads a save;
// a restore clears the page's storage, writes the saved keys, replaces the address and then holds the game's start-up (a top-level await that never ends: the page is
// being replaced, so nothing may write the old state back). Outside a local run the body is dropped by the bundler.
import { restorePlan, restoreStem } from './claudeShot.ts'

if (import.meta.env.DEV) {
  const stem = restoreStem(location.search)
  if (stem) {
    const r = await fetch(`/__claude/inbox/${stem}.json`) // (a top-level await: the game's modules wait for it, so the saves are in place before any of them reads one)
    if (!r.ok) throw new Error(`?restore=${stem}: no screenshots/inbox/${stem}.json (${r.status})`)
    const plan = restorePlan(await r.json(), location.origin)
    localStorage.clear()
    sessionStorage.clear()
    for (const [k, v] of Object.entries(plan.saves)) localStorage.setItem(k, v)
    location.replace(plan.href)
    await new Promise<never>(() => {}) // (the page is being replaced: the game's modules never start, so nothing writes the old state back)
  }
}

// The pool logic of the character view (Q274), without any engine: which requested characters get an object this frame (the nearest ones within range, at most `max`), and which
// pooled slot each one uses (the same one as last frame when possible, so its animation goes on; else a free slot of its model; else a new slot while there is room; else a free
// slot of another model is replaced). Slots that are not used are reported so the view can hide them. Generic over what a slot is.
export interface PoolRequest { key: string; model: string; x: number; z: number }

/** The requests within `range` m of (cx, cz), nearest first, at most `max` (ties keep their order). A request with `keep` (the player's own crew) is placed before all others, wherever it is, and takes a place even when `max` others are nearer. */
export function selectNearest<T extends { x: number; z: number; keep?: boolean }>(reqs: readonly T[], cx: number, cz: number, max: number, range: number): T[] {
  const keyed: { r: T; d: number; i: number }[] = []
  reqs.forEach((r, i) => { const d = Math.hypot(r.x - cx, r.z - cz); if (r.keep || d <= range) keyed.push({ r, d, i }) })
  keyed.sort((a, b) => Number(!!b.r.keep) - Number(!!a.r.keep) || a.d - b.d || a.i - b.i)
  return keyed.slice(0, Math.max(0, max)).map((k) => k.r)
}

interface SlotRec<S> { slot: S; model: string; key: string | undefined }

export class SlotPool<S> {
  private slots: SlotRec<S>[] = []
  constructor(private readonly make: (model: string) => S, private readonly drop: (s: S) => void, private readonly cap: number) {}
  /** How many slots exist (used or hidden). */
  get size(): number { return this.slots.length }
  /** How many are in use after the last `assign`. */
  get used(): number { return this.slots.filter((s) => s.key !== undefined).length }
  /**
   * Gives every request a slot. Returns the (request, slot, fresh) triples (`fresh`: the slot was not showing this key last frame, so the view should start its animation anew)
   * and the slots that went unused (to hide). The requests must be at most `cap` many (select them first); extras are ignored.
   */
  assign<R extends PoolRequest>(reqs: readonly R[]): { used: { req: R; slot: S; fresh: boolean }[]; idle: S[] } {
    const wanted = reqs.slice(0, this.cap)
    const byKey = new Map<string, SlotRec<S>>()
    for (const rec of this.slots) if (rec.key !== undefined) byKey.set(rec.key, rec)
    const keep = new Map<R, SlotRec<S>>()
    const taken = new Set<SlotRec<S>>()
    for (const r of wanted) { // same key, same model: keep the slot
      const rec = byKey.get(r.key)
      if (rec && rec.model === r.model && !taken.has(rec)) { keep.set(r, rec); taken.add(rec) }
    }
    const used: { req: R; slot: S; fresh: boolean }[] = []
    for (const r of wanted) {
      let rec = keep.get(r)
      let fresh = false
      if (!rec) {
        fresh = true
        rec = this.slots.find((s) => !taken.has(s) && s.model === r.model)
        if (!rec && this.slots.length < this.cap) { rec = { slot: this.make(r.model), model: r.model, key: undefined }; this.slots.push(rec) }
        if (!rec) { // full: replace a free slot of another model
          const i = this.slots.findIndex((s) => !taken.has(s))
          if (i < 0) continue
          this.drop(this.slots[i]!.slot)
          rec = { slot: this.make(r.model), model: r.model, key: undefined }
          this.slots[i] = rec
        }
        taken.add(rec)
      }
      rec.key = r.key
      used.push({ req: r, slot: rec.slot, fresh })
    }
    const idle: S[] = []
    for (const rec of this.slots) if (!taken.has(rec)) { rec.key = undefined; idle.push(rec.slot) }
    return { used, idle }
  }
  destroy(): void { for (const s of this.slots) this.drop(s.slot); this.slots = [] }
}

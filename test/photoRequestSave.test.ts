// The saved photo requests (Q342): the text round trip, bad rows dropped, another version or unreadable = an empty book.
import { describe, expect, it } from 'vitest'
import { decodePhotoRequests, encodePhotoRequests, photoRequestsKey } from '../src/sim/photoRequestSave.ts'
import type { PhotoBook } from '../src/sim/photoRequests.ts'

describe('photo request save', () => {
  it('has its own key per seed', () => { expect(photoRequestsKey(7)).toBe('shifting-sands:photoRequests:v1:seed7') })
  it('round trips every state, kind and the night flag', () => {
    const b: PhotoBook = { requests: [{ giver: 'mayor:2', rung: 0, kind: 'lh', night: false, state: 'paid' }, { giver: 'mayor:2', rung: 1, kind: 'pirate', night: true, state: 'taken' }, { giver: 'mayor:5', rung: 3, kind: 'sandfish', night: false, state: 'accepted' }] }
    expect(JSON.parse(encodePhotoRequests(b)).v).toBe(1)
    expect(decodePhotoRequests(encodePhotoRequests(b))).toEqual(b)
  })
  it('drops bad rows one by one: an unknown kind, a repeated (giver, rung), a bad giver, rung, night or state, a wrong length', () => {
    const q = [['mayor:1', 0, 'lh', 0, 0], ['mayor:1', 0, 'train', 0, 0], ['mayor:1', 1, 'dragon', 0, 0], ['Mayor 1', 1, 'lh', 0, 0], ['mayor:1', 10, 'lh', 0, 0], ['mayor:1', 2, 'lh', 2, 0], ['mayor:1', 3, 'lh', 0, 3], ['mayor:1', 4, 'lh', 0], 'x', ['mayor:1', 5, 'ghost', 1, 2]]
    expect(decodePhotoRequests(JSON.stringify({ v: 1, q })).requests).toEqual([{ giver: 'mayor:1', rung: 0, kind: 'lh', night: false, state: 'accepted' }, { giver: 'mayor:1', rung: 5, kind: 'ghost', night: true, state: 'paid' }])
  })
  it('missing, unreadable or another version = an empty book', () => {
    for (const t of [null, undefined, '', 'not json', '{', JSON.stringify({ v: 2, q: [['mayor:1', 0, 'lh', 0, 0]] }), JSON.stringify({ q: [] }), 'null']) expect(decodePhotoRequests(t)).toEqual({ requests: [] })
    expect(decodePhotoRequests(JSON.stringify({ v: 1 }))).toEqual({ requests: [] })
  })
})

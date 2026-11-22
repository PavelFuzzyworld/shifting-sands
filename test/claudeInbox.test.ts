// Q609: the dev server's "send to Claude" inbox (tools/claudeInbox.ts): who may use it, what a drop must look like, the rate limit, the GET path.
import { describe, expect, it } from 'vitest'
import { allowDrop, inboxStem, isLoopback, MAX_BODY, MAX_PER_MINUTE, parseShot, refusal } from '../tools/claudeInbox.ts'
import { uniqueStem } from '../src/dev/claudeShot.ts'

const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]).toString('base64')
const body = (o: unknown): Buffer => Buffer.from(JSON.stringify(o))

describe('Q609 claude inbox', () => {
  it('answers only this machine', () => {
    for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) expect(isLoopback(a)).toBe(true)
    for (const a of ['192.168.1.20', '::ffff:192.168.1.20', '10.0.0.1', undefined, '']) expect(isLoopback(a)).toBe(false)
  })
  it('refuses the LAN, foreign pages and non-JSON posts', () => {
    const ok = { remote: '127.0.0.1', contentType: 'application/json', origin: 'http://localhost:5173', host: 'localhost:5173', post: true }
    expect(refusal(ok)).toBeUndefined()
    expect(refusal({ ...ok, origin: undefined })).toBeUndefined() // (a same-origin GET or a tool sends no Origin)
    expect(refusal({ ...ok, contentType: 'application/json; charset=utf-8' })).toBeUndefined()
    expect(refusal({ ...ok, remote: '192.168.1.20' })).toBe('only from this machine')
    expect(refusal({ ...ok, origin: 'https://evil.example' })).toBe('foreign origin')
    expect(refusal({ ...ok, origin: 'null' })).toBe('foreign origin')
    expect(refusal({ ...ok, origin: 'http://localhost:9999' })).toBe('foreign origin')
    expect(refusal({ ...ok, contentType: 'text/plain' })).toBe('expected application/json')
    expect(refusal({ ...ok, contentType: undefined })).toBe('expected application/json')
    expect(refusal({ ...ok, contentType: undefined, post: false })).toBeUndefined()
  })
  it('accepts a PNG data URL and a state object', () => {
    const r = parseShot(body({ png: PNG, state: { v: 1 } }))
    expect(r.png.subarray(1, 4).toString()).toBe('PNG')
    expect(r.state).toEqual({ v: 1 })
  })
  it('rejects bad bodies with the reason', () => {
    expect(() => parseShot(Buffer.from('{not json'))).toThrow('not JSON')
    expect(() => parseShot(body({ png: 'data:image/jpeg;base64,AAAA', state: {} }))).toThrow('PNG data URL')
    expect(() => parseShot(body({ png: 'data:image/png;base64,' + Buffer.from('GIF89a-not-a-png-at-all').toString('base64'), state: {} }))).toThrow('PNG data URL')
    expect(() => parseShot(body({ png: PNG }))).toThrow('state')
    expect(() => parseShot(body({ png: PNG, state: [1] }))).toThrow('state')
    expect(() => parseShot(Buffer.alloc(MAX_BODY + 1, 32))).toThrow('too large')
  })
  it('writes at most MAX_PER_MINUTE drops a minute', () => {
    let times: number[] = []
    for (let i = 0; i < MAX_PER_MINUTE; i++) { const r = allowDrop(times, 1000 + i); expect(r.ok).toBe(true); times = r.times }
    expect(allowDrop(times, 2000).ok).toBe(false)
    expect(allowDrop(times, 1000 + 60000).ok).toBe(true) // (the first one has left the minute)
  })
  it('names a collision -2, -3 and serves only drop names', () => {
    const files = new Set(['2026-11-22-141410', '2026-11-22-141410-2'])
    expect(uniqueStem('2026-11-22-141410', (s) => files.has(s))).toBe('2026-11-22-141410-3')
    expect(inboxStem('/2026-11-22-141410.json')).toBe('2026-11-22-141410')
    expect(inboxStem('/2026-11-22-141410-2.json?t=1')).toBe('2026-11-22-141410-2')
    expect(inboxStem('/..%2F..%2Fpackage.json')).toBeUndefined()
    expect(inboxStem('/../x.json')).toBeUndefined()
    expect(inboxStem('/2026-11-22-141410.png')).toBeUndefined()
  })
})

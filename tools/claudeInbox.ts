// Q609 (Pavel 2026-11-22): the dev server's side of "send to Claude" (src/dev/claudeShot.ts, src/dev/claudeDev.ts). Dev server only (`apply: 'serve'`): a build has no
// such endpoint. POST /__claude/shot with a JSON body { png: <PNG data URL>, state: <ShotState> } writes screenshots/inbox/<stem>.png and <stem>.json (the stem = the
// local date and time, YYYY-MM-DD-HHMMSS, -2... when taken) and answers { stem }; GET /__claude/inbox/<stem>.json answers a saved state (?restore=<stem>,
// src/dev/claudeRestore.ts). screenshots/ is git-ignored (Pavel 2026-11-20). Claude watches the folder (docs/develop.md).
// SAFETY: `npm run dev` listens on the LAN (vite --host), so both endpoints answer ONLY this machine (a loopback address), a POST must be JSON (a foreign page's
// fetch then needs a CORS preflight, which this server never grants), an Origin header must name this server, a body is at most MAX_BODY, and at most
// MAX_PER_MINUTE drops are written a minute. The checks below are pure (test/claudeInbox.test.ts).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { isStem, shotStem, uniqueStem } from '../src/dev/claudeShot.ts'

/** The largest body accepted (a 4K window as a PNG data URL is well under this). */
export const MAX_BODY = 20 * 1024 * 1024
/** Drops written per rolling minute, at most. */
export const MAX_PER_MINUTE = 10
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** This machine: IPv4 / IPv6 loopback, and IPv4 loopback mapped into IPv6. */
export const isLoopback = (addr: string | undefined): boolean => addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'

/** Why a request to the inbox is refused, or undefined when it may go on. `post`: the shot endpoint (needs a JSON body). */
export function refusal(r: { remote?: string; contentType?: string; origin?: string; host?: string; post: boolean }): string | undefined {
  if (!isLoopback(r.remote)) return 'only from this machine'
  if (r.origin !== undefined && r.origin !== 'null') {
    let h: string
    try { h = new URL(r.origin).host } catch { return 'bad origin' }
    if (!r.host || h !== r.host) return 'foreign origin'
  } else if (r.origin === 'null') return 'foreign origin'
  if (r.post && !/^application\/json\b/i.test(r.contentType ?? '')) return 'expected application/json'
  return undefined
}

/** A POST body -> the PNG bytes and the state, or throws with the reason (too large, not JSON, not a PNG data URL, no state). */
export function parseShot(body: Buffer): { png: Buffer; state: Record<string, unknown> } {
  if (body.length > MAX_BODY) throw new Error('too large')
  let o: { png?: unknown; state?: unknown }
  try { o = JSON.parse(body.toString('utf8')) as typeof o } catch { throw new Error('not JSON') }
  const b64 = typeof o?.png === 'string' ? /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(o.png)?.[1] : undefined
  const png = b64 ? Buffer.from(b64, 'base64') : undefined
  if (!png || png.length < 16 || !png.subarray(0, 8).equals(PNG_MAGIC)) throw new Error('expected png: a PNG data URL')
  if (!o.state || typeof o.state !== 'object' || Array.isArray(o.state)) throw new Error('expected state: an object')
  return { png, state: o.state as Record<string, unknown> }
}

/** Rate limit: the times (ms) of the drops of the last minute, `now` included when it is allowed; `ok` false = refuse this one. */
export function allowDrop(times: readonly number[], now: number, max = MAX_PER_MINUTE): { ok: boolean; times: number[] } {
  const recent = times.filter((t) => now - t < 60000)
  return recent.length >= max ? { ok: false, times: recent } : { ok: true, times: [...recent, now] }
}

/** The stem of a GET /__claude/inbox/<stem>.json path (after the mount point), or undefined. */
export function inboxStem(url: string): string | undefined {
  const m = /^\/?([^/?]+)\.json(\?.*)?$/.exec(url)
  return m && isStem(m[1]!) ? m[1] : undefined
}

export function claudeInbox(dir: string): Plugin {
  let drops: number[] = []
  return {
    name: 'claude-inbox',
    apply: 'serve',
    configureServer(server) {
      const why = (req: import('node:http').IncomingMessage, post: boolean): string | undefined =>
        refusal({ remote: req.socket.remoteAddress, contentType: req.headers['content-type'], origin: req.headers.origin, host: req.headers.host, post })
      server.middlewares.use('/__claude/shot', (req, res) => {
        const no = req.method !== 'POST' ? 'POST only' : why(req, true)
        if (no) { res.statusCode = 403; res.end(no); return }
        const parts: Buffer[] = []
        let size = 0
        req.on('data', (c: Buffer) => { size += c.length; if (size <= MAX_BODY) parts.push(c) })
        req.on('end', () => {
          try {
            if (size > MAX_BODY) throw new Error('too large')
            const { png, state } = parseShot(Buffer.concat(parts))
            const r = allowDrop(drops, Date.now())
            drops = r.times
            if (!r.ok) throw new Error(`more than ${MAX_PER_MINUTE} a minute`)
            mkdirSync(dir, { recursive: true })
            const stem = uniqueStem(shotStem(new Date()), (s) => existsSync(join(dir, `${s}.png`)) || existsSync(join(dir, `${s}.json`)))
            writeFileSync(join(dir, `${stem}.png`), png)
            writeFileSync(join(dir, `${stem}.json`), JSON.stringify({ ...state, png: `${stem}.png` }, null, 1) + '\n')
            server.config.logger.info(`claude-inbox: screenshots/inbox/${stem}.png`, { timestamp: true })
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ stem }))
          } catch (e) {
            res.statusCode = 400
            res.end(String((e as Error).message))
          }
        })
      })
      server.middlewares.use('/__claude/inbox/', (req, res, next) => {
        const stem = req.method === 'GET' ? inboxStem(req.url ?? '') : undefined
        if (!stem) { next(); return }
        const no = why(req, false)
        if (no) { res.statusCode = 403; res.end(no); return }
        const f = join(dir, `${stem}.json`)
        if (!existsSync(f)) { res.statusCode = 404; res.end(); return }
        res.setHeader('Content-Type', 'application/json')
        res.end(readFileSync(f))
      })
    },
  }
}

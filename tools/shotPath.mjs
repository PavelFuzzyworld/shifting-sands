// Screenshots are local only (screenshots/, git-ignored) and named YYYY-MM-DD-name.png (Pavel 2026-11-20, Q522).
// shotPath('screenshots/q497/hud.png') -> 'screenshots/q497/2026-11-20-hud.png' (today, local time). A name already dated is left alone.
import { basename, dirname, join } from 'node:path'

export function today() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function shotPath(path) {
  const base = basename(path)
  if (/^\d{4}-\d{2}-\d{2}-/.test(base)) return path
  const dir = dirname(path)
  const name = `${today()}-${base}`
  return dir === '.' ? name : join(dir, name)
}

export const shot = shotPath

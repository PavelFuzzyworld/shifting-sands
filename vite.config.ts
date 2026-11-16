import { defineConfig } from 'vitest/config'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import fuzzyworld from 'fuzzyworld-tools/vite'

// `npm run build:itch` sets ITCH=1: relative base, and no fuzzyworld plugin (it forces /<app>/).
const itch = !!process.env.ITCH

/** Git short sha (+ '-dirty' with uncommitted changes) for the performance report; 'unknown' when git is missing or this is not a checkout. */
function buildId(): string {
  try {
    const run = (c: string): string => execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    return run('git rev-parse --short HEAD') + (run('git status --porcelain') ? '-dirty' : '')
  } catch {
    return 'unknown'
  }
}

/** The date (YYYY-MM-DD) of the commit built, for the About panel; 'unknown' without git. */
function buildDate(): string {
  try { return execSync('git log -1 --format=%cs', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return 'unknown' }
}
const pkgVersion = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string }).version ?? '0'

export default defineConfig({
  define: { __BUILD__: JSON.stringify(buildId()), __BUILD_DATE__: JSON.stringify(buildDate()), __VERSION__: JSON.stringify(pkgVersion) },
  base: itch ? './' : undefined,
  plugins: itch ? [] : [fuzzyworld()],
  build: { target: 'es2022', assetsInlineLimit: 0, outDir: itch ? 'dist-itch' : 'dist' },
  server: { forwardConsole: { unhandledErrors: true, logLevels: ['error', 'warn', 'info', 'log'] } },
  test: { testTimeout: 30000 },
})

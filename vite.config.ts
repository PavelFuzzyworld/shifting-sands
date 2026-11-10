import { defineConfig } from 'vitest/config'
import fuzzyworld from 'fuzzyworld-tools/vite'

// `npm run build:itch` sets ITCH=1: relative base, and no fuzzyworld plugin (it forces /<app>/).
const itch = !!process.env.ITCH

export default defineConfig({
  base: itch ? './' : undefined,
  plugins: itch ? [] : [fuzzyworld()],
  build: { target: 'es2022', assetsInlineLimit: 0, outDir: itch ? 'dist-itch' : 'dist' },
  server: { forwardConsole: { unhandledErrors: true, logLevels: ['error', 'warn', 'info', 'log'] } },
  test: { testTimeout: 30000 },
})

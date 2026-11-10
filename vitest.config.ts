import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

export default defineConfig({
  resolve: { alias: { electron: resolve('src/test/electron.ts') } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    maxWorkers: 4,
    restoreMocks: true,
    clearMocks: true,
    testTimeout: 5000
  }
})

import { defineConfig } from 'vitest/config'
import { resolve }      from 'path'

export default defineConfig({
  resolve: {
    alias: [
      // Subpath imports must come before the bare package alias
      {
        find: /^@tradebook\/shared\/(.+)$/,
        replacement: resolve(__dirname, '../shared/src/$1.ts'),
      },
      {
        find: '@tradebook/shared',
        replacement: resolve(__dirname, '../shared/src/index.ts'),
      },
    ],
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/__tests__/**/*.test.ts'],
  },
})

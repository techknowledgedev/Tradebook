import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema:    './packages/shared/src/schema/tables.ts',
  out:       './packages/desktop/migrations',
  dialect:   'sqlite',
  dbCredentials: {
    url: './data/tradebook.db',
  },
  verbose: true,
  strict:  true,
})

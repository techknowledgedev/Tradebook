import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { router, adminProcedure } from '../init'
import { existsSync, mkdirSync, copyFileSync, readdirSync } from 'fs'
import { join, basename } from 'path'

/**
 * Backup router — creates/restores SQLite DB file copies.
 * Desktop: uses ctx.dbPath and ctx.backupDir.
 * Web/server: not supported.
 */
export const backupRouter = router({
  create: adminProcedure.mutation(({ ctx }) => {
    if (!ctx.dbPath || !ctx.backupDir) {
      throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Backup is only available in the desktop app' })
    }
    if (!existsSync(ctx.dbPath) || ctx.dbPath === ':memory:') {
      throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'No database file to back up' })
    }
    mkdirSync(ctx.backupDir, { recursive: true })
    const ts = new Date().toISOString().replace(/[:.]/g, '-')
    const dest = join(ctx.backupDir, `tradebook-backup-${ts}.db`)
    copyFileSync(ctx.dbPath, dest)
    return { filePath: dest }
  }),

  restore: adminProcedure
    .input(z.object({ filePath: z.string().min(1) }))
    .mutation(({ ctx, input }) => {
      if (!ctx.dbPath || !ctx.backupDir) {
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Restore is only available in the desktop app' })
      }
      if (!existsSync(input.filePath)) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Backup file not found' })
      }
      // Create a safety backup of current db before overwriting
      mkdirSync(ctx.backupDir, { recursive: true })
      const ts = new Date().toISOString().replace(/[:.]/g, '-')
      const safetyDest = join(ctx.backupDir, `pre-restore-${ts}.db`)
      if (existsSync(ctx.dbPath)) copyFileSync(ctx.dbPath, safetyDest)
      // Overwrite current db with backup
      copyFileSync(input.filePath, ctx.dbPath)
      return { success: true, message: 'Restore complete — please restart the app.' }
    }),

  list: adminProcedure.query(({ ctx }) => {
    if (!ctx.backupDir || !existsSync(ctx.backupDir)) return [] as string[]
    return readdirSync(ctx.backupDir)
      .filter((f) => f.endsWith('.db'))
      .sort()
      .reverse()
      .map((f) => join(ctx.backupDir!, f))
  }),
})

import { z } from 'zod'
import { eq, desc, and, gte, lte, like } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { auditLogs, users } from '../../schema/tables'

export const auditLogsRouter = router({
  list: protectedProcedure
    .input(z.object({
      page:    z.number().int().positive().default(1),
      perPage: z.number().int().min(10).max(200).default(50),
      from:      z.string().optional(),
      to:        z.string().optional(),
      action:    z.string().optional(),
      entity:    z.string().optional(),
      userId:    z.number().int().positive().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const { page, perPage, from, to, action, entity, userId } = input
      const offset = (page - 1) * perPage

      const where = and(
        from   ? gte(auditLogs.createdAt, from)   : undefined,
        to     ? lte(auditLogs.createdAt, to + 'T23:59:59') : undefined,
        action ? like(auditLogs.action, `%${action}%`) : undefined,
        entity ? eq(auditLogs.entity, entity)          : undefined,
        userId ? eq(auditLogs.userId, userId)           : undefined,
      )

      const [rows, countRows] = await Promise.all([
        ctx.db
          .select({
            id:          auditLogs.id,
            action:      auditLogs.action,
            entity:      auditLogs.entity,
            entityId:    auditLogs.entityId,
            oldData:     auditLogs.oldData,
            newData:     auditLogs.newData,
            ipAddress:   auditLogs.ipAddress,
            createdAt:   auditLogs.createdAt,
            username:    users.username,
            displayName: users.displayName,
          })
          .from(auditLogs)
          .leftJoin(users, eq(auditLogs.userId, users.id))
          .where(where)
          .orderBy(desc(auditLogs.id))
          .limit(perPage)
          .offset(offset),
        ctx.db
          .select({ count: auditLogs.id })
          .from(auditLogs)
          .where(where),
      ])

      return {
        rows,
        total: countRows.length,
        page,
        perPage,
      }
    }),

  /** Purge old audit logs (admin only) */
  purge: adminProcedure
    .input(z.object({ before: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(auditLogs).where(lte(auditLogs.createdAt, input.before))
      return { success: true }
    }),
})

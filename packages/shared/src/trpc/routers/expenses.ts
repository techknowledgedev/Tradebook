import { z } from 'zod'
import { desc, gte, lte, and, sql, eq } from 'drizzle-orm'
import { TRPCError } from '@trpc/server'
import { router, protectedProcedure, adminProcedure } from '../init'
import { expenses, expenseCategories } from '../../schema/tables'
import { createExpenseCategorySchema, createExpenseSchema, paginationSchema, reportDateRangeSchema } from '../../schema/validators'

export const expensesRouter = router({
  categories: router({
    list: protectedProcedure.query(({ ctx }) =>
      ctx.db.select().from(expenseCategories).orderBy(expenseCategories.name),
    ),
    create: adminProcedure.input(createExpenseCategorySchema).mutation(async ({ ctx, input }) => {
      const [row] = await ctx.db.insert(expenseCategories).values(input).returning()
      return row
    }),
  }),

  list: protectedProcedure
    .input(paginationSchema.merge(reportDateRangeSchema.partial()))
    .query(async ({ ctx, input }) => {
      const { page, perPage, from, to } = input
      const offset = (page - 1) * perPage
      const where = and(
        from ? gte(expenses.paidAt, from) : undefined,
        to   ? lte(expenses.paidAt, to)   : undefined,
        // branch isolation — branch-assigned users see only their branch's expenses
        ctx.user.branchId !== null ? eq(expenses.branchId, ctx.user.branchId) : undefined,
      )
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(expenses).where(where).orderBy(desc(expenses.paidAt)).limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(expenses).where(where),
      ])
      return { rows, total: countRows[0]?.count ?? 0 }
    }),

  create: protectedProcedure
    .input(createExpenseSchema)
    .mutation(async ({ ctx, input }) => {
      // branch-assigned users always record against their own branch
      const branchId = ctx.user.branchId ?? input.branchId ?? null
      const [row] = await ctx.db.insert(expenses).values({ ...input, branchId, createdBy: ctx.user.id }).returning()
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const branchGuard = ctx.user.branchId !== null ? eq(expenses.branchId, ctx.user.branchId) : undefined
      const [existing] = await ctx.db.select({ id: expenses.id }).from(expenses)
        .where(and(eq(expenses.id, input.id), branchGuard)).limit(1)
      if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Expense not found' })
      await ctx.db.delete(expenses).where(eq(expenses.id, input.id))
      return { success: true }
    }),
})

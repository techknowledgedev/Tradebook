import { z } from 'zod'
import { desc, gte, lte, and, sql } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { expenses, expenseCategories } from '../../schema/tables'
import { createExpenseCategorySchema, createExpenseSchema, paginationSchema, reportDateRangeSchema } from '../../schema/validators'
import { eq } from 'drizzle-orm'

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
      const [row] = await ctx.db.insert(expenses).values({ ...input, createdBy: ctx.user.id }).returning()
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(expenses).where(eq(expenses.id, input.id))
      return { success: true }
    }),
})

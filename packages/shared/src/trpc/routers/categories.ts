import { z } from 'zod'
import { eq, isNull, like, desc, sql } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { categories } from '../../schema/tables'
import { createCategorySchema, updateCategorySchema } from '../../schema/validators'

export const categoriesRouter = router({
  list: protectedProcedure
    .input(z.object({ search: z.string().default('') }).default({}))
    .query(async ({ ctx, input }) => {
      return ctx.db.select().from(categories)
        .where(input.search ? like(categories.name, `%${input.search}%`) : undefined)
        .orderBy(categories.sortOrder, categories.name)
    }),

  create: adminProcedure
    .input(createCategorySchema)
    .mutation(async ({ ctx, input }) => {
      const [row] = await ctx.db.insert(categories).values(input).returning()
      return row
    }),

  update: adminProcedure
    .input(updateCategorySchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      await ctx.db.update(categories).set(data).where(eq(categories.id, id))
      const [row] = await ctx.db.select().from(categories).where(eq(categories.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(categories).where(eq(categories.id, input.id))
      return { success: true }
    }),
})

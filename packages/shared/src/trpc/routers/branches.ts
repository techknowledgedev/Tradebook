import { z } from 'zod'
import { eq, desc } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { branches } from '../../schema/tables'

const branchInputSchema = z.object({
  name:      z.string().min(1).max(100).trim(),
  address:   z.string().max(255).default(''),
  phone:     z.string().max(30).default(''),
  isDefault: z.boolean().default(false),
  isActive:  z.boolean().default(true),
})

export const branchesRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.select().from(branches).orderBy(desc(branches.isDefault), branches.name)
  }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db.select().from(branches).where(eq(branches.id, input.id)).limit(1)
      return row ?? null
    }),

  create: adminProcedure
    .input(branchInputSchema)
    .mutation(async ({ ctx, input }) => {
      if (input.isDefault) {
        await ctx.db.update(branches).set({ isDefault: false })
      }
      const [row] = await ctx.db.insert(branches).values(input).returning()
      return row
    }),

  update: adminProcedure
    .input(branchInputSchema.extend({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      if (data.isDefault) {
        await ctx.db.update(branches).set({ isDefault: false })
      }
      await ctx.db.update(branches).set(data).where(eq(branches.id, id))
      const [row] = await ctx.db.select().from(branches).where(eq(branches.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const [row] = await ctx.db.select().from(branches).where(eq(branches.id, input.id)).limit(1)
      if (row?.isDefault) throw new Error('Cannot delete the default branch')
      await ctx.db.delete(branches).where(eq(branches.id, input.id))
      return { success: true }
    }),

  setDefault: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(branches).set({ isDefault: false })
      await ctx.db.update(branches).set({ isDefault: true }).where(eq(branches.id, input.id))
      return { success: true }
    }),
})

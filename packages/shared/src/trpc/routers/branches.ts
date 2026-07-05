import { z } from 'zod'
import { eq, desc, sql } from 'drizzle-orm'
import { TRPCError } from '@trpc/server'
import { router, protectedProcedure, adminProcedure } from '../init'
import { branches, users, products, saleInvoices, purchaseInvoices, customers, suppliers } from '../../schema/tables'

const branchInputSchema = z.object({
  name:      z.string().min(1).max(100).trim(),
  address:   z.string().max(255).default(''),
  phone:     z.string().max(30).default(''),
  // Short code for per-branch invoice numbers (BR1-INV-00042); '' = global numbering
  code:      z.string().trim().regex(/^[A-Za-z0-9]{0,6}$/, 'Code must be 0-6 letters/digits')
               .transform((s) => s.toUpperCase()).default(''),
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
      if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Branch not found' })
      if (row.isDefault) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot delete the default branch' })

      // Refuse to hard-delete a branch that still owns data — orphaned rows would
      // silently escape branch isolation. Deactivate the branch instead.
      const count = sql<number>`count(*)`
      const [u, p, s, po, c, sp] = await Promise.all([
        ctx.db.select({ count }).from(users).where(eq(users.branchId, input.id)),
        ctx.db.select({ count }).from(products).where(eq(products.branchId, input.id)),
        ctx.db.select({ count }).from(saleInvoices).where(eq(saleInvoices.branchId, input.id)),
        ctx.db.select({ count }).from(purchaseInvoices).where(eq(purchaseInvoices.branchId, input.id)),
        ctx.db.select({ count }).from(customers).where(eq(customers.branchId, input.id)),
        ctx.db.select({ count }).from(suppliers).where(eq(suppliers.branchId, input.id)),
      ])
      const userCount     = u[0]?.count ?? 0
      const productCount  = p[0]?.count ?? 0
      const saleCount     = s[0]?.count ?? 0
      const purchaseCount = po[0]?.count ?? 0
      const customerCount = c[0]?.count ?? 0
      const supplierCount = sp[0]?.count ?? 0
      const total = userCount + productCount + saleCount + purchaseCount + customerCount + supplierCount
      if (total > 0) {
        throw new TRPCError({
          code:    'BAD_REQUEST',
          message: `Branch still has data (${userCount} users, ${productCount} products, ${saleCount} sales, ${purchaseCount} purchases, ${customerCount} customers, ${supplierCount} suppliers). Reassign or deactivate the branch instead.`,
        })
      }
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

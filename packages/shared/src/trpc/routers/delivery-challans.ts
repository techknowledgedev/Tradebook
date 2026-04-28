import { z } from 'zod'
import { eq, desc, sql } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import {
  deliveryChallans, saleInvoices, saleInvoiceItems,
} from '../../schema/tables'
import { createChallanSchema, paginationSchema } from '../../schema/validators'

export const deliveryChallansRouter = router({
  list: protectedProcedure
    .input(paginationSchema)
    .query(async ({ ctx, input }) => {
      const { page, perPage, sortDir } = input
      const offset = (page - 1) * perPage
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(deliveryChallans)
          .orderBy(sortDir === 'asc' ? deliveryChallans.challanDate : desc(deliveryChallans.challanDate))
          .limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(deliveryChallans),
      ])
      return { rows, total: countRows[0]?.count ?? 0, page, perPage }
    }),

  byInvoiceId: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [challan] = await ctx.db.select().from(deliveryChallans)
        .where(eq(deliveryChallans.invoiceId, input.invoiceId)).limit(1)
      if (!challan) return null
      // Fetch invoice items for the PDF
      const items = await ctx.db.select().from(saleInvoiceItems)
        .where(eq(saleInvoiceItems.invoiceId, input.invoiceId))
        .orderBy(saleInvoiceItems.sortOrder)
      return { ...challan, items }
    }),

  create: protectedProcedure
    .input(createChallanSchema)
    .mutation(async ({ ctx, input }) => {
      // Verify invoice exists
      const [invoice] = await ctx.db.select({ id: saleInvoices.id })
        .from(saleInvoices).where(eq(saleInvoices.id, input.invoiceId)).limit(1)
      if (!invoice) throw new Error('Invoice not found')

      const [existing] = await ctx.db.select({ id: deliveryChallans.id })
        .from(deliveryChallans).where(eq(deliveryChallans.invoiceId, input.invoiceId)).limit(1)
      if (existing) throw new Error('Challan already exists for this invoice')

      const [challan] = await ctx.db.insert(deliveryChallans).values({
        challanNo:       `TEMP-${Date.now()}`,
        invoiceId:       input.invoiceId,
        challanDate:     input.challanDate,
        vehicleNo:       input.vehicleNo,
        driverName:      input.driverName,
        deliveryAddress: input.deliveryAddress,
        notes:           input.notes,
        createdBy:       ctx.user.id,
      }).returning()

      const challanNo = `DC-${String(challan!.id).padStart(5, '0')}`
      await ctx.db.update(deliveryChallans)
        .set({ challanNo })
        .where(eq(deliveryChallans.id, challan!.id))

      return { ...challan!, challanNo }
    }),

  updateStatus: protectedProcedure
    .input(z.object({
      id:     z.number().int().positive(),
      status: z.enum(['pending', 'delivered', 'returned']),
    }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(deliveryChallans)
        .set({ status: input.status, updatedAt: new Date().toISOString() })
        .where(eq(deliveryChallans.id, input.id))
      return { success: true }
    }),

  update: protectedProcedure
    .input(z.object({
      id:              z.number().int().positive(),
      challanDate:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      vehicleNo:       z.string().max(30).optional(),
      driverName:      z.string().max(100).optional(),
      deliveryAddress: z.string().max(500).optional(),
      notes:           z.string().max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      await ctx.db.update(deliveryChallans)
        .set({ ...data, updatedAt: new Date().toISOString() })
        .where(eq(deliveryChallans.id, id))
      return { success: true }
    }),
})

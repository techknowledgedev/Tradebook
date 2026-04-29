import { z } from 'zod'
import { and, eq, isNull, lte, desc } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure, requireFeature } from '../init'
import { recurringInvoices, customers } from '../../schema/tables'

// ── Item shape stored inside templateData JSON ────────────────────────────────
const recurringItemSchema = z.object({
  productId:      z.number().int().positive().optional(),
  productName:    z.string().min(1),
  sku:            z.string().default(''),
  unit:           z.string().default('pcs'),
  quantity:       z.number().positive(),
  sellingPrice:   z.number().int().min(0),  // paisa
  discountAmount: z.number().int().min(0).default(0),
  taxRate:        z.number().int().min(0).max(10000).default(0),  // basis pts
  hsnCode:        z.string().default(''),
})

const createRecurringSchema = z.object({
  customerId:  z.number().int().positive(),
  frequency:   z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  items:       z.array(recurringItemSchema).min(1),
})

/** Advance a YYYY-MM-DD date string by the given frequency */
function advanceDate(dateStr: string, frequency: string): string {
  const d = new Date(dateStr + 'T00:00:00')
  switch (frequency) {
    case 'daily':     d.setDate(d.getDate() + 1); break
    case 'weekly':    d.setDate(d.getDate() + 7); break
    case 'monthly':   d.setMonth(d.getMonth() + 1); break
    case 'quarterly': d.setMonth(d.getMonth() + 3); break
    case 'yearly':    d.setFullYear(d.getFullYear() + 1); break
  }
  return d.toISOString().slice(0, 10)
}

export const recurringRouter = router({
  /** List all recurring schedules (premium: recurring) */
  list: protectedProcedure
    .use(requireFeature('recurring'))
    .query(async ({ ctx }) => {
      const rows = await ctx.db
        .select({
          id:              recurringInvoices.id,
          customerId:      recurringInvoices.customerId,
          customerName:    customers.name,
          frequency:       recurringInvoices.frequency,
          nextDueDate:     recurringInvoices.nextDueDate,
          endDate:         recurringInvoices.endDate,
          isActive:        recurringInvoices.isActive,
          lastGeneratedAt: recurringInvoices.lastGeneratedAt,
          templateData:    recurringInvoices.templateData,
          createdAt:       recurringInvoices.createdAt,
        })
        .from(recurringInvoices)
        .leftJoin(customers, eq(recurringInvoices.customerId, customers.id))
        .orderBy(desc(recurringInvoices.createdAt))
      return rows.map((r) => ({
        ...r,
        items: JSON.parse(r.templateData ?? '[]') as z.infer<typeof recurringItemSchema>[],
      }))
    }),

  /** Create a new recurring schedule (admin, premium: recurring) */
  create: adminProcedure
    .use(requireFeature('recurring'))
    .input(createRecurringSchema)
    .mutation(async ({ ctx, input }) => {
      const { items, ...rest } = input
      const [row] = await ctx.db.insert(recurringInvoices).values({
        ...rest,
        templateData:    JSON.stringify(items),
        createdBy:       ctx.user.id,
      }).returning()
      return row
    }),

  /** Toggle active/inactive */
  toggle: adminProcedure
    .use(requireFeature('recurring'))
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db.select({ isActive: recurringInvoices.isActive })
        .from(recurringInvoices).where(eq(recurringInvoices.id, input.id)).limit(1)
      if (!existing) throw new Error('Not found')
      await ctx.db.update(recurringInvoices)
        .set({ isActive: !existing.isActive, updatedAt: new Date().toISOString() })
        .where(eq(recurringInvoices.id, input.id))
      return { ok: true }
    }),

  /** Delete a recurring schedule */
  delete: adminProcedure
    .use(requireFeature('recurring'))
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(recurringInvoices).where(eq(recurringInvoices.id, input.id))
      return { ok: true }
    }),

  /**
   * Run due schedules and return the number of invoices generated.
   * Called by the Electron main process on startup and daily interval.
   * Also callable from the UI for manual triggering.
   */
  processDue: adminProcedure
    .use(requireFeature('recurring'))
    .mutation(async ({ ctx }) => {
      const today = new Date().toISOString().slice(0, 10)

      // Get all active schedules whose nextDueDate <= today
      const due = await ctx.db
        .select()
        .from(recurringInvoices)
        .where(and(
          eq(recurringInvoices.isActive, true),
          lte(recurringInvoices.nextDueDate, today),
        ))

      let generated = 0
      for (const schedule of due) {
        // Skip if endDate is set and has passed
        if (schedule.endDate && schedule.endDate < today) {
          await ctx.db.update(recurringInvoices)
            .set({ isActive: false, updatedAt: new Date().toISOString() })
            .where(eq(recurringInvoices.id, schedule.id))
          continue
        }

        const items = JSON.parse(schedule.templateData ?? '[]') as z.infer<typeof recurringItemSchema>[]
        const subtotal = items.reduce((s, i) => s + i.sellingPrice * i.quantity - i.discountAmount, 0)
        const taxAmount = items.reduce((s, i) => {
          const lineBase = i.sellingPrice * i.quantity - i.discountAmount
          return s + Math.round(lineBase * i.taxRate / 10000)
        }, 0)
        const total = subtotal + taxAmount

        // Generate invoice number: REC-YYYYMMDD-scheduleId
        const invoiceNo = `REC-${today.replace(/-/g, '')}-${schedule.id}`

        // Insert the invoice using raw SQL via drizzle (avoids duplicating create logic)
        // We insert directly — the caller (Electron scheduler) will handle conflicts
        await ctx.db.run(
          `INSERT OR IGNORE INTO sale_invoices
             (invoice_no, customer_id, invoice_date, status, subtotal, tax_amount, total, amount_paid, notes, created_by)
           VALUES (?, ?, ?, 'confirmed', ?, ?, ?, 0, 'Auto-generated recurring invoice', ?)`,
          [invoiceNo, schedule.customerId, today, subtotal, taxAmount, total, ctx.user.id],
        )

        // Insert invoice items
        const [inv] = await ctx.db.run(
          `SELECT id FROM sale_invoices WHERE invoice_no = ?`,
          [invoiceNo],
        ) as unknown as Array<{ id: number }>

        if (inv?.id) {
          for (let i = 0; i < items.length; i++) {
            const item = items[i]!
            const lineBase    = item.sellingPrice * item.quantity - item.discountAmount
            const lineTaxAmt  = Math.round(lineBase * item.taxRate / 10000)
            const lineTotal   = lineBase + lineTaxAmt
            await ctx.db.run(
              `INSERT OR IGNORE INTO sale_invoice_items
                 (invoice_id, product_id, product_name, sku, unit, quantity, selling_price,
                  discount_amount, tax_rate, tax_amount, line_total, sort_order, hsn_code, cost_price)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
              [inv.id, item.productId ?? null, item.productName, item.sku, item.unit,
               item.quantity, item.sellingPrice, item.discountAmount, item.taxRate,
               lineTaxAmt, lineTotal, i, item.hsnCode],
            )
          }
          generated++
        }

        // Advance nextDueDate
        const newNextDue = advanceDate(schedule.nextDueDate, schedule.frequency)
        await ctx.db.update(recurringInvoices)
          .set({
            nextDueDate:     newNextDue,
            lastGeneratedAt: today,
            updatedAt:       new Date().toISOString(),
          })
          .where(eq(recurringInvoices.id, schedule.id))
      }

      return { generated }
    }),
})

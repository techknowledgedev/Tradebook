import { z } from 'zod'
import { and, gte, lte, desc, sql, eq, isNull, ne, lt } from 'drizzle-orm'
import { router, protectedProcedure, requireFeature } from '../init'
import {
  saleInvoices, purchaseInvoices, expenses,
  saleInvoiceItems, purchaseInvoiceItems,
  products, productStocks, customers, suppliers, categories, settings,
} from '../../schema/tables'
import { reportDateRangeSchema } from '../../schema/validators'
import {
  splitGst, gstStateCode, isInterState,
  rateWiseTax, totalGstHeads, netGstPayable,
  type RateTaxLine,
} from '../../utils/gst'
import type { AppContext } from '../context'

function scopedBranchId(ctx: Pick<AppContext, 'user'>, requested?: number): number | undefined {
  return ctx.user?.branchId ?? requested
}

const gstReturnRangeSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export const reportsRouter = router({
  /** Dashboard KPIs for a date range */
  dashboard: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx, input.branchId)

      const [saleStats] = await ctx.db
        .select({
          total:    sql<number>`coalesce(sum(total), 0)`,
          count:    sql<number>`count(*)`,
          avgOrder: sql<number>`coalesce(avg(total), 0)`,
        })
        .from(saleInvoices)
        .where(and(
          isNull(saleInvoices.deletedAt),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const [purchaseStats] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(total), 0)` })
        .from(purchaseInvoices)
        .where(and(
          isNull(purchaseInvoices.deletedAt),
          gte(purchaseInvoices.invoiceDate, from),
          lte(purchaseInvoices.invoiceDate, to),
          branchId !== undefined ? eq(purchaseInvoices.branchId, branchId) : undefined,
        ))

      const [expenseStats] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(amount), 0)` })
        .from(expenses)
        .where(and(
          gte(expenses.paidAt, from),
          lte(expenses.paidAt, to),
          branchId !== undefined ? eq(expenses.branchId, branchId) : undefined,
        ))

      // Calculate COGS (Cost of Goods Sold) using historical cost prices stored at time of sale
      const [cogsStats] = await ctx.db
        .select({
          cogs: sql<number>`coalesce(sum(${saleInvoiceItems.quantity} * ${saleInvoiceItems.costPrice}), 0)`,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const grossProfit = (saleStats?.total ?? 0) - (cogsStats?.cogs ?? 0)
      const netProfit   = grossProfit - (expenseStats?.total ?? 0)

      return {
        totalRevenue:    saleStats?.total     ?? 0,
        totalPurchases:  purchaseStats?.total  ?? 0,
        totalExpenses:   expenseStats?.total   ?? 0,
        grossProfit,
        netProfit,
        invoiceCount:    saleStats?.count      ?? 0,
        averageOrder:    saleStats?.avgOrder   ?? 0,
      }
    }),

  /** Top selling products for a date range */
  topProducts: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema.extend({ limit: z.number().int().min(1).max(50).default(10) }))
    .query(async ({ ctx, input }) => {
      const { from, to, limit } = input
      const branchId = scopedBranchId(ctx, input.branchId)
      return ctx.db
        .select({
          productId:   saleInvoiceItems.productId,
          productName: saleInvoiceItems.productName,
          sku:         saleInvoiceItems.sku,
          totalQty:    sql<number>`sum(${saleInvoiceItems.quantity})`,
          totalRevenue:sql<number>`sum(${saleInvoiceItems.lineTotal})`,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .groupBy(saleInvoiceItems.productId, saleInvoiceItems.productName, saleInvoiceItems.sku)
        .orderBy(desc(sql`sum(${saleInvoiceItems.lineTotal})`))
        .limit(limit)
    }),

  /** Daily sales trend for charts */
  salesTrend: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      return ctx.db
        .select({
          date:    saleInvoices.invoiceDate,
          revenue: sql<number>`sum(${saleInvoices.total})`,
          count:   sql<number>`count(*)`,
        })
        .from(saleInvoices)
        .where(and(
          isNull(saleInvoices.deletedAt),
          gte(saleInvoices.invoiceDate, input.from),
          lte(saleInvoices.invoiceDate, input.to),
          scopedBranchId(ctx, input.branchId) !== undefined ? eq(saleInvoices.branchId, scopedBranchId(ctx, input.branchId)!) : undefined,
        ))
        .groupBy(saleInvoices.invoiceDate)
        .orderBy(saleInvoices.invoiceDate)
    }),

  /** Profit & Loss summary */
  profitAndLoss: protectedProcedure
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx, input.branchId)

      // Sales details — line items for COGS via sellingPrice (gross revenue)
      const [saleRow] = await ctx.db
        .select({
          revenue:   sql<number>`coalesce(sum(${saleInvoices.total}), 0)`,
          taxAmount: sql<number>`coalesce(sum(${saleInvoices.taxAmount}), 0)`,
          discount:  sql<number>`coalesce(sum(${saleInvoices.discountAmount}), 0)`,
          count:     sql<number>`count(*)`,
        })
        .from(saleInvoices)
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const [cogsRow] = await ctx.db
        .select({ cogs: sql<number>`coalesce(sum(${saleInvoiceItems.quantity} * ${saleInvoiceItems.costPrice}), 0)` })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, and(
          eq(saleInvoiceItems.invoiceId, saleInvoices.id),
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const [expenseRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)` })
        .from(expenses)
        .where(and(
          gte(expenses.paidAt, from),
          lte(expenses.paidAt, to),
          branchId !== undefined ? eq(expenses.branchId, branchId) : undefined,
        ))

      // Monthly breakdown
      const monthlyBreakdown = await ctx.db
        .select({
          month:   sql<string>`strftime('%Y-%m', ${saleInvoices.invoiceDate})`,
          revenue: sql<number>`sum(${saleInvoices.total})`,
        })
        .from(saleInvoices)
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .groupBy(sql`strftime('%Y-%m', ${saleInvoices.invoiceDate})`)
        .orderBy(sql`strftime('%Y-%m', ${saleInvoices.invoiceDate})`)

      const revenue     = saleRow?.revenue    ?? 0
      const cogs        = cogsRow?.cogs   ?? 0
      const totalExpenses = expenseRow?.total ?? 0
      const grossProfit = revenue - cogs
      const netProfit   = grossProfit - totalExpenses

      return {
        revenue, cogs, discounts: saleRow?.discount ?? 0, taxCollected: saleRow?.taxAmount ?? 0,
        grossProfit, totalExpenses, netProfit,
        invoiceCount: saleRow?.count ?? 0,
        monthlyBreakdown,
      }
    }),

  /** Customer aging — outstanding receivables by days overdue */
  customerAging: protectedProcedure
    .query(async ({ ctx }) => {
      const today = new Date().toISOString().slice(0, 10)
      const branchId = scopedBranchId(ctx)
      const invoiceRows = await ctx.db
        .select({
          invoiceId: saleInvoices.id,
          invoiceNo:  saleInvoices.invoiceNo,
          invoiceDate: saleInvoices.invoiceDate,
          dueDate:   saleInvoices.dueDate,
          customerId: saleInvoices.customerId,
          total:     saleInvoices.total,
          amountPaid: saleInvoices.amountPaid,
          status:    saleInvoices.status,
          customerName: customers.name,
          balance: sql<number>`${saleInvoices.total} - ${saleInvoices.amountPaid}`,
          daysOverdue: sql<number>`max(0, cast(julianday(${today}) - julianday(coalesce(${saleInvoices.dueDate}, ${saleInvoices.invoiceDate})) as integer))`,
          bucket: sql<string>`case
            when max(0, cast(julianday(${today}) - julianday(coalesce(${saleInvoices.dueDate}, ${saleInvoices.invoiceDate})) as integer)) = 0 then 'current'
            when max(0, cast(julianday(${today}) - julianday(coalesce(${saleInvoices.dueDate}, ${saleInvoices.invoiceDate})) as integer)) <= 30 then '1-30'
            when max(0, cast(julianday(${today}) - julianday(coalesce(${saleInvoices.dueDate}, ${saleInvoices.invoiceDate})) as integer)) <= 60 then '31-60'
            when max(0, cast(julianday(${today}) - julianday(coalesce(${saleInvoices.dueDate}, ${saleInvoices.invoiceDate})) as integer)) <= 90 then '61-90'
            else '90+'
          end`,
        })
        .from(saleInvoices)
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          sql`${saleInvoices.status} IN ('confirmed', 'partial')`,
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .orderBy(saleInvoices.invoiceDate)

      const openingRows = await ctx.db
        .select({
          invoiceId: sql<number | null>`null`,
          invoiceNo: sql<string>`'Opening Balance'`,
          invoiceDate: customers.createdAt,
          dueDate: sql<string | null>`null`,
          customerId: customers.id,
          total: customers.openingBalance,
          amountPaid: sql<number>`0`,
          status: sql<string>`'opening'`,
          customerName: customers.name,
          balance: customers.openingBalance,
          daysOverdue: sql<number>`0`,
          bucket: sql<string>`'current'`,
        })
        .from(customers)
        .where(and(
          isNull(customers.deletedAt),
          ne(customers.openingBalance, 0),
          branchId !== undefined ? eq(customers.branchId, branchId) : undefined,
        ))

      return [...openingRows, ...invoiceRows]
    }),

  /** Supplier aging — outstanding payables */
  supplierAging: protectedProcedure
    .query(async ({ ctx }) => {
      const today = new Date().toISOString().slice(0, 10)
      const branchId = scopedBranchId(ctx)
      const invoiceRows = await ctx.db
        .select({
          invoiceId:   purchaseInvoices.id,
          invoiceNo:   purchaseInvoices.invoiceNo,
          invoiceDate: purchaseInvoices.invoiceDate,
          dueDate:     purchaseInvoices.dueDate,
          supplierId:  purchaseInvoices.supplierId,
          total:       purchaseInvoices.total,
          amountPaid:  purchaseInvoices.amountPaid,
          status:      purchaseInvoices.status,
          supplierName: suppliers.name,
          balance: sql<number>`${purchaseInvoices.total} - ${purchaseInvoices.amountPaid}`,
          daysOverdue: sql<number>`max(0, cast(julianday(${today}) - julianday(coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate})) as integer))`,
          bucket: sql<string>`case
            when max(0, cast(julianday(${today}) - julianday(coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate})) as integer)) = 0 then 'current'
            when max(0, cast(julianday(${today}) - julianday(coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate})) as integer)) <= 30 then '1-30'
            when max(0, cast(julianday(${today}) - julianday(coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate})) as integer)) <= 60 then '31-60'
            when max(0, cast(julianday(${today}) - julianday(coalesce(${purchaseInvoices.dueDate}, ${purchaseInvoices.invoiceDate})) as integer)) <= 90 then '61-90'
            else '90+'
          end`,
        })
        .from(purchaseInvoices)
        .leftJoin(suppliers, eq(purchaseInvoices.supplierId, suppliers.id))
        .where(and(
          isNull(purchaseInvoices.deletedAt),
          sql`${purchaseInvoices.status} IN ('confirmed', 'partial')`,
          branchId !== undefined ? eq(purchaseInvoices.branchId, branchId) : undefined,
        ))
        .orderBy(purchaseInvoices.invoiceDate)

      const openingRows = await ctx.db
        .select({
          invoiceId: sql<number | null>`null`,
          invoiceNo: sql<string>`'Opening Balance'`,
          invoiceDate: suppliers.createdAt,
          dueDate: sql<string | null>`null`,
          supplierId: suppliers.id,
          total: suppliers.openingBalance,
          amountPaid: sql<number>`0`,
          status: sql<string>`'opening'`,
          supplierName: suppliers.name,
          balance: suppliers.openingBalance,
          daysOverdue: sql<number>`0`,
          bucket: sql<string>`'current'`,
        })
        .from(suppliers)
        .where(and(
          isNull(suppliers.deletedAt),
          ne(suppliers.openingBalance, 0),
          branchId !== undefined ? eq(suppliers.branchId, branchId) : undefined,
        ))

      return [...openingRows, ...invoiceRows]
    }),

  /** Inventory valuation — current stock × cost price, by category */
  inventoryValuation: protectedProcedure
    .use(requireFeature('gst-filing'))
    .query(async ({ ctx }) => {
      const branchId = scopedBranchId(ctx)
      if (branchId !== undefined) {
        const rows = await ctx.db
          .select({
            productId:    products.id,
            productName:  products.name,
            sku:          products.sku,
            unit:         products.unit,
            quantity:     productStocks.quantity,
            costPrice:    products.costPrice,
            sellingPrice: products.sellingPrice,
            minStock:     productStocks.minStock,
            categoryId:   products.categoryId,
            categoryName: categories.name,
          })
          .from(productStocks)
          .innerJoin(products, eq(productStocks.productId, products.id))
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .where(and(
            eq(productStocks.branchId, branchId),
            isNull(products.deletedAt),
            sql`${products.isActive} = 1`,
          ))
          .orderBy(categories.name, products.name)

        return rows.map((r) => ({
          ...r,
          stockValue:   Math.round(r.quantity * r.costPrice),
          retailValue:  Math.round(r.quantity * r.sellingPrice),
          isLowStock:   r.quantity <= r.minStock,
        }))
      }

      const rows = await ctx.db
        .select({
          productId:    products.id,
          productName:  products.name,
          sku:          products.sku,
          unit:         products.unit,
          quantity:     products.quantity,
          costPrice:    products.costPrice,
          sellingPrice: products.sellingPrice,
          minStock:     products.minStock,
          categoryId:   products.categoryId,
          categoryName: categories.name,
        })
        .from(products)
        .leftJoin(categories, eq(products.categoryId, categories.id))
        .where(and(
          isNull(products.deletedAt),
          sql`${products.isActive} = 1`,
          branchId !== undefined ? eq(products.branchId, branchId) : undefined,
        ))
        .orderBy(categories.name, products.name)

      return rows.map((r) => ({
        ...r,
        stockValue:   Math.round(r.quantity * r.costPrice),
        retailValue:  Math.round(r.quantity * r.sellingPrice),
        isLowStock:   r.quantity <= r.minStock,
      }))
    }),

  /** Low stock report */
  lowStock: protectedProcedure
    .query(async ({ ctx }) => {
      const branchId = scopedBranchId(ctx)
      if (branchId !== undefined) {
        return ctx.db
          .select({
            id:           products.id,
            name:         products.name,
            sku:          products.sku,
            unit:         products.unit,
            quantity:     productStocks.quantity,
            minStock:     productStocks.minStock,
            costPrice:    products.costPrice,
            categoryName: categories.name,
          })
          .from(productStocks)
          .innerJoin(products, eq(productStocks.productId, products.id))
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .where(and(
            eq(productStocks.branchId, branchId),
            isNull(products.deletedAt),
            sql`${products.isActive} = 1`,
            sql`${productStocks.quantity} <= ${productStocks.minStock}`,
          ))
          .orderBy(productStocks.quantity)
      }

      const rows = await ctx.db
        .select({
          id:           products.id,
          name:         products.name,
          sku:          products.sku,
          unit:         products.unit,
          quantity:     products.quantity,
          minStock:     products.minStock,
          costPrice:    products.costPrice,
          categoryName: categories.name,
        })
        .from(products)
        .leftJoin(categories, eq(products.categoryId, categories.id))
        .where(and(
          isNull(products.deletedAt),
          sql`${products.isActive} = 1`,
          sql`${products.quantity} <= ${products.minStock}`,
          branchId !== undefined ? eq(products.branchId, branchId) : undefined,
        ))
        .orderBy(products.quantity)

      return rows
    }),

  /** Tax collected on sales — line-item tax by period */
  taxCollected: protectedProcedure
    .use(requireFeature('gst-filing'))
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx, input.branchId)

      const [business] = await ctx.db.select({ gstin: settings.businessTaxId }).from(settings).limit(1)

      const lineRows = await ctx.db
        .select({
          productName: saleInvoiceItems.productName,
          sku:         saleInvoiceItems.sku,
          taxRate:     saleInvoiceItems.taxRate,
          taxAmount:   saleInvoiceItems.taxAmount,
          lineTotal:   saleInvoiceItems.lineTotal,
          qty:         saleInvoiceItems.quantity,
          customerGstin: customers.taxId,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          sql`${saleInvoiceItems.taxRate} > 0`,
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const grouped = new Map<string, {
        productName: string
        sku: string
        taxRate: number
        taxAmount: number
        lineTotal: number
        taxableValue: number
        qty: number
        cgst: number
        sgst: number
        igst: number
      }>()
      for (const row of lineRows) {
        const key = `${row.productName}\u0000${row.sku}\u0000${row.taxRate}`
        const current = grouped.get(key) ?? {
          productName: row.productName,
          sku: row.sku,
          taxRate: row.taxRate,
          taxAmount: 0,
          lineTotal: 0,
          taxableValue: 0,
          qty: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
        }
        const split = splitGst(row.taxAmount, business?.gstin, row.customerGstin)
        current.taxAmount += row.taxAmount
        current.lineTotal += row.lineTotal
        current.taxableValue += row.lineTotal - row.taxAmount
        current.qty += row.qty
        current.cgst += split.cgst
        current.sgst += split.sgst
        current.igst += split.igst
        grouped.set(key, current)
      }
      const rows = [...grouped.values()].sort((a, b) => b.taxAmount - a.taxAmount)

      const totalTax = rows.reduce((s, r) => s + r.taxAmount, 0)
      const totalSales = rows.reduce((s, r) => s + r.lineTotal, 0)
      const totalTaxable = rows.reduce((s, r) => s + r.taxableValue, 0)
      const totalCgst = rows.reduce((s, r) => s + r.cgst, 0)
      const totalSgst = rows.reduce((s, r) => s + r.sgst, 0)
      const totalIgst = rows.reduce((s, r) => s + r.igst, 0)

      return { rows, totalTax, totalSales, totalTaxable, totalCgst, totalSgst, totalIgst }
    }),

  /** Daily cash register — all money-in/out transactions for a single day */
  dailyCash: protectedProcedure
    .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
    .query(async ({ ctx, input }) => {
      const { date } = input
      const branchId = scopedBranchId(ctx)

      const [salesRow] = await ctx.db
        .select({
          cashIn:  sql<number>`coalesce(sum(${saleInvoices.cashReceived}), 0)`,
          change:  sql<number>`coalesce(sum(${saleInvoices.changeGiven}), 0)`,
          total:   sql<number>`coalesce(sum(${saleInvoices.total}), 0)`,
          count:   sql<number>`count(*)`,
        })
        .from(saleInvoices)
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          eq(saleInvoices.invoiceDate, date),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const [expRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)`, count: sql<number>`count(*)` })
        .from(expenses)
        .where(and(
          eq(expenses.paidAt, date),
          branchId !== undefined ? eq(expenses.branchId, branchId) : undefined,
        ))

      const [purchRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${purchaseInvoices.total}), 0)`, count: sql<number>`count(*)` })
        .from(purchaseInvoices)
        .where(and(
          isNull(purchaseInvoices.deletedAt),
          ne(purchaseInvoices.status, 'cancelled'),
          eq(purchaseInvoices.invoiceDate, date),
          branchId !== undefined ? eq(purchaseInvoices.branchId, branchId) : undefined,
        ))

      const saleTxns = await ctx.db
        .select({
          invoiceNo:    saleInvoices.invoiceNo,
          customerName: customers.name,
          total:        saleInvoices.total,
          method:       saleInvoices.paymentMethod,
          cashReceived: saleInvoices.cashReceived,
          changeGiven:  saleInvoices.changeGiven,
        })
        .from(saleInvoices)
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          eq(saleInvoices.invoiceDate, date),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .orderBy(saleInvoices.id)

      const expTxns = await ctx.db
        .select({
          description: expenses.description,
          amount:      expenses.amount,
          method:      expenses.method,
        })
        .from(expenses)
        .where(and(
          eq(expenses.paidAt, date),
          branchId !== undefined ? eq(expenses.branchId, branchId) : undefined,
        ))
        .orderBy(expenses.id)

      const grossCashIn  = salesRow?.cashIn ?? 0
      const changeOut    = salesRow?.change ?? 0
      const expTotal     = expRow?.total ?? 0
      const netCash      = grossCashIn - changeOut - expTotal

      return {
        date,
        salesCount:     salesRow?.count     ?? 0,
        salesTotal:     salesRow?.total     ?? 0,
        cashReceived:   grossCashIn,
        changeGiven:    changeOut,
        expenseCount:   expRow?.count       ?? 0,
        expenseTotal:   expRow?.total       ?? 0,
        purchaseCount:  purchRow?.count     ?? 0,
        purchaseTotal:  purchRow?.total     ?? 0,
        netCash,
        transactions:   saleTxns,
        expenseDetails: expTxns,
      }
    }),

  /** Balance sheet snapshot — assets vs liabilities */
  balanceSheet: protectedProcedure
    .query(async ({ ctx }) => {
      const branchId = scopedBranchId(ctx)
      // Assets
      const [stockRow] = await ctx.db
        .select({ value: sql<number>`coalesce(sum(cast(${products.quantity} as real) * ${products.costPrice}), 0)` })
        .from(products)
        .where(and(
          isNull(products.deletedAt),
          sql`${products.isActive} = 1`,
          branchId !== undefined ? eq(products.branchId, branchId) : undefined,
        ))

      const [receivableRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${saleInvoices.total} - ${saleInvoices.amountPaid}), 0)` })
        .from(saleInvoices)
        .where(and(
          isNull(saleInvoices.deletedAt),
          sql`${saleInvoices.status} IN ('confirmed','partial')`,
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      // Liabilities
      const [payableRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${purchaseInvoices.total} - ${purchaseInvoices.amountPaid}), 0)` })
        .from(purchaseInvoices)
        .where(and(
          isNull(purchaseInvoices.deletedAt),
          sql`${purchaseInvoices.status} IN ('confirmed','partial')`,
          branchId !== undefined ? eq(purchaseInvoices.branchId, branchId) : undefined,
        ))

      const [custBalRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${customers.openingBalance}), 0)` })
        .from(customers)
        .where(sql`${customers.openingBalance} > 0`)

      const [suppBalRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${suppliers.openingBalance}), 0)` })
        .from(suppliers)
        .where(sql`${suppliers.openingBalance} > 0`)

      const inventoryValue = stockRow?.value        ?? 0
      const receivables    = receivableRow?.total   ?? 0
      const payables       = payableRow?.total      ?? 0
      const custOpen       = custBalRow?.total      ?? 0   // customers owe us
      const suppOpen       = suppBalRow?.total      ?? 0   // we owe suppliers

      const totalAssets      = inventoryValue + receivables + custOpen
      const totalLiabilities = payables + suppOpen
      const equity           = totalAssets - totalLiabilities

      return {
        assets: {
          inventoryValue,
          receivables,
          openingBalances: custOpen,
          total: totalAssets,
        },
        liabilities: {
          payables,
          openingBalances: suppOpen,
          total: totalLiabilities,
        },
        equity,
      }
    }),

  /**
   * GSTR-1 export data — structured for GST portal import (B2B, B2C, HSN summary).
   * Requires the 'gst-filing' premium feature.
   */
  gstr1Export: protectedProcedure
    .use(requireFeature('gst-filing'))    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx, input.branchId)
      const [business] = await ctx.db.select({ gstin: settings.businessTaxId }).from(settings).limit(1)

      // Fetch all confirmed / partial sale invoices in the range with customer info
      const invoices = await ctx.db
        .select({
          invoiceNo:    saleInvoices.invoiceNo,
          invoiceDate:  saleInvoices.invoiceDate,
          customerId:   saleInvoices.customerId,
          customerName: customers.name,
          customerGstin: customers.taxId,
          total:        saleInvoices.total,
          taxAmount:    saleInvoices.taxAmount,
          discountAmount: saleInvoices.discountAmount,
        })
        .from(saleInvoices)
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .orderBy(saleInvoices.invoiceDate)

      // B2B: invoices to registered businesses (have GSTIN)
      const b2b = invoices
        .filter((i) => i.customerGstin && i.customerGstin.length >= 15)
        .map((i) => {
          const split = splitGst(i.taxAmount, business?.gstin, i.customerGstin)
          return {
            invoiceNo:    i.invoiceNo,
            invoiceDate:  i.invoiceDate,
            customerName: i.customerName ?? 'Unknown',
            gstin:        i.customerGstin ?? '',
            taxableValue: i.total - i.taxAmount,
            taxAmount:    i.taxAmount,
            cgst:         split.cgst,
            sgst:         split.sgst,
            igst:         split.igst,
            invoiceValue: i.total,
          }
        })

      // B2C: invoices to unregistered customers
      const b2c = invoices
        .filter((i) => !i.customerGstin || i.customerGstin.length < 15)
        .map((i) => {
          const split = splitGst(i.taxAmount, business?.gstin, i.customerGstin)
          return {
            invoiceNo:    i.invoiceNo,
            invoiceDate:  i.invoiceDate,
            customerName: i.customerName ?? 'Walk-in',
            taxableValue: i.total - i.taxAmount,
            taxAmount:    i.taxAmount,
            cgst:         split.cgst,
            sgst:         split.sgst,
            igst:         split.igst,
            invoiceValue: i.total,
          }
        })

      // HSN Summary: grouped by HSN code + tax rate
      const hsnLineRows = await ctx.db
        .select({
          hsnCode:   saleInvoiceItems.hsnCode,
          taxRate:   saleInvoiceItems.taxRate,
          totalQty:  saleInvoiceItems.quantity,
          taxable:   sql<number>`${saleInvoiceItems.lineTotal} - ${saleInvoiceItems.taxAmount}`,
          taxAmt:    saleInvoiceItems.taxAmount,
          lineTotal: saleInvoiceItems.lineTotal,
          customerGstin: customers.taxId,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const hsnGroups = new Map<string, {
        hsnCode: string
        taxRate: number
        totalQty: number
        taxableValue: number
        cgst: number
        sgst: number
        igst: number
        totalTax: number
        totalValue: number
      }>()
      for (const row of hsnLineRows) {
        const hsnCode = row.hsnCode || 'N/A'
        const key = `${hsnCode}\u0000${row.taxRate}`
        const current = hsnGroups.get(key) ?? {
          hsnCode,
          taxRate: row.taxRate,
          totalQty: 0,
          taxableValue: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalTax: 0,
          totalValue: 0,
        }
        const split = splitGst(row.taxAmt, business?.gstin, row.customerGstin)
        current.totalQty += row.totalQty
        current.taxableValue += row.taxable
        current.cgst += split.cgst
        current.sgst += split.sgst
        current.igst += split.igst
        current.totalTax += row.taxAmt
        current.totalValue += row.lineTotal
        hsnGroups.set(key, current)
      }
      const hsnSummary = [...hsnGroups.values()].sort((a, b) => a.hsnCode.localeCompare(b.hsnCode))

      const totalTaxable = invoices.reduce((s, i) => s + i.total - i.taxAmount, 0)
      const totalTax     = invoices.reduce((s, i) => s + i.taxAmount, 0)
      const totalValue   = invoices.reduce((s, i) => s + i.total, 0)
      const totalCgst = [...b2b, ...b2c].reduce((s, i) => s + i.cgst, 0)
      const totalSgst = [...b2b, ...b2c].reduce((s, i) => s + i.sgst, 0)
      const totalIgst = [...b2b, ...b2c].reduce((s, i) => s + i.igst, 0)

      return {
        period: { from, to },
        summary: { invoiceCount: invoices.length, totalTaxable, totalTax, totalCgst, totalSgst, totalIgst, totalValue },
        b2b,
        b2c,
        hsnSummary,
      }
    }),

  /**
   * GSTR-1 return data — B2B invoices (rate-wise) and consolidated B2CS rows.
   * Excludes deleted, cancelled and draft invoices; branch-isolated.
   */
  gstr1: protectedProcedure
    .input(gstReturnRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx)
      const [business] = await ctx.db.select({ gstin: settings.businessTaxId }).from(settings).limit(1)
      const sellerGstin = business?.gstin

      const invoiceFilter = and(
        isNull(saleInvoices.deletedAt),
        ne(saleInvoices.status, 'cancelled'),
        ne(saleInvoices.status, 'draft'),
        gte(saleInvoices.invoiceDate, from),
        lte(saleInvoices.invoiceDate, to),
        branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
      )

      const invoices = await ctx.db
        .select({
          id:            saleInvoices.id,
          invoiceNo:     saleInvoices.invoiceNo,
          invoiceDate:   saleInvoices.invoiceDate,
          total:         saleInvoices.total,
          taxAmount:     saleInvoices.taxAmount,
          customerName:  customers.name,
          customerGstin: customers.taxId,
        })
        .from(saleInvoices)
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(invoiceFilter)
        .orderBy(saleInvoices.invoiceDate, saleInvoices.id)

      const itemRows = await ctx.db
        .select({
          invoiceId: saleInvoiceItems.invoiceId,
          taxRate:   saleInvoiceItems.taxRate,
          taxAmount: saleInvoiceItems.taxAmount,
          lineTotal: saleInvoiceItems.lineTotal,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .where(invoiceFilter)

      const itemsByInvoice = new Map<number, RateTaxLine[]>()
      for (const row of itemRows) {
        const list = itemsByInvoice.get(row.invoiceId) ?? []
        list.push({ taxRate: row.taxRate, taxAmount: row.taxAmount, lineTotal: row.lineTotal })
        itemsByInvoice.set(row.invoiceId, list)
      }

      const b2b: {
        gstin: string
        customerName: string
        invoiceNo: string
        invoiceDate: string
        invoiceValue: number
        placeOfSupply: string
        rateWise: ReturnType<typeof rateWiseTax>
      }[] = []
      // Unregistered lines pooled by supply type for the consolidated B2CS rows
      const b2csIntraLines: RateTaxLine[] = []
      const b2csInterLines: RateTaxLine[] = []

      for (const inv of invoices) {
        const buyerState = gstStateCode(inv.customerGstin)
        const interState = isInterState(sellerGstin, inv.customerGstin)
        const lines = itemsByInvoice.get(inv.id) ?? []
        if (buyerState !== null) {
          b2b.push({
            gstin:         (inv.customerGstin ?? '').trim().toUpperCase(),
            customerName:  inv.customerName ?? 'Unknown',
            invoiceNo:     inv.invoiceNo,
            invoiceDate:   inv.invoiceDate,
            invoiceValue:  inv.total,
            placeOfSupply: buyerState,
            rateWise:      rateWiseTax(lines, interState),
          })
        } else {
          // Unregistered buyers default to intra-state (point-of-sale supply)
          ;(interState ? b2csInterLines : b2csIntraLines).push(...lines)
        }
      }

      const b2cs = [
        ...rateWiseTax(b2csIntraLines, false).map((r) => ({ ...r, interState: false })),
        ...rateWiseTax(b2csInterLines, true).map((r) => ({ ...r, interState: true })),
      ].sort((a, b) => a.taxRate - b.taxRate || Number(a.interState) - Number(b.interState))

      return {
        period: { from, to },
        b2b,
        b2cs,
        summary: {
          totalInvoices: invoices.length,
          totalTaxable:  invoices.reduce((s, i) => s + i.total - i.taxAmount, 0),
          totalTax:      invoices.reduce((s, i) => s + i.taxAmount, 0),
          totalValue:    invoices.reduce((s, i) => s + i.total, 0),
        },
      }
    }),

  /**
   * GSTR-3B summary — outward liability (3.1a), eligible ITC on purchases (4A5)
   * and net payable per head. Same exclusions and branch isolation as GSTR-1.
   */
  gstr3b: protectedProcedure
    .input(gstReturnRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx)
      const [business] = await ctx.db.select({ gstin: settings.businessTaxId }).from(settings).limit(1)
      const sellerGstin = business?.gstin

      const saleLines = await ctx.db
        .select({
          lineTotal:  saleInvoiceItems.lineTotal,
          taxAmount:  saleInvoiceItems.taxAmount,
          buyerGstin: customers.taxId,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          ne(saleInvoices.status, 'draft'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))

      const purchaseLines = await ctx.db
        .select({
          lineTotal:     purchaseInvoiceItems.lineTotal,
          taxAmount:     purchaseInvoiceItems.taxAmount,
          supplierGstin: suppliers.taxId,
        })
        .from(purchaseInvoiceItems)
        .innerJoin(purchaseInvoices, eq(purchaseInvoiceItems.invoiceId, purchaseInvoices.id))
        .leftJoin(suppliers, eq(purchaseInvoices.supplierId, suppliers.id))
        .where(and(
          isNull(purchaseInvoices.deletedAt),
          ne(purchaseInvoices.status, 'cancelled'),
          ne(purchaseInvoices.status, 'draft'),
          gte(purchaseInvoices.invoiceDate, from),
          lte(purchaseInvoices.invoiceDate, to),
          branchId !== undefined ? eq(purchaseInvoices.branchId, branchId) : undefined,
        ))

      const outward = totalGstHeads(saleLines.map((l) => ({
        lineTotal:  l.lineTotal,
        taxAmount:  l.taxAmount,
        interState: isInterState(sellerGstin, l.buyerGstin),
      })))
      const inwardITC = totalGstHeads(purchaseLines.map((l) => ({
        lineTotal:  l.lineTotal,
        taxAmount:  l.taxAmount,
        interState: isInterState(sellerGstin, l.supplierGstin),
      })))

      return {
        period: { from, to },
        outward,
        inwardITC,
        netPayable: netGstPayable(outward, inwardITC),
      }
    }),

  /** Top customers by revenue (premium: analytics feature required) */
  customerRevenue: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema.extend({ limit: z.number().int().min(1).max(50).default(10) }))
    .query(async ({ ctx, input }) => {
      const { from, to, limit } = input
      const branchId = scopedBranchId(ctx, input.branchId)
      const rows = await ctx.db
        .select({
          customerId:   saleInvoices.customerId,
          customerName: customers.name,
          totalRevenue: sql<number>`sum(${saleInvoices.total})`,
          invoiceCount: sql<number>`count(*)`,
          totalPaid:    sql<number>`sum(${saleInvoices.amountPaid})`,
        })
        .from(saleInvoices)
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .groupBy(saleInvoices.customerId, customers.name)
        .orderBy(desc(sql`sum(${saleInvoices.total})`))
        .limit(limit)
      return rows.map((r) => ({
        customerId:   r.customerId,
        customerName: r.customerName ?? 'Walk-in',
        totalRevenue: r.totalRevenue,
        invoiceCount: r.invoiceCount,
        outstanding:  r.totalRevenue - r.totalPaid,
      }))
    }),

  /** Profit margin by product category (premium: analytics feature required) */
  profitMargins: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx, input.branchId)
      const rows = await ctx.db
        .select({
          categoryName: categories.name,
          revenue:      sql<number>`sum(${saleInvoiceItems.lineTotal})`,
          cogs:         sql<number>`sum(${saleInvoiceItems.quantity} * ${saleInvoiceItems.costPrice})`,
          qty:          sql<number>`sum(${saleInvoiceItems.quantity})`,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, and(
          eq(saleInvoiceItems.invoiceId, saleInvoices.id),
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .leftJoin(products, eq(saleInvoiceItems.productId, products.id))
        .leftJoin(categories, eq(products.categoryId, categories.id))
        .groupBy(categories.name)
        .orderBy(desc(sql`sum(${saleInvoiceItems.lineTotal})`))
      return rows.map((r) => {
        const margin = r.revenue > 0 ? Math.round(((r.revenue - r.cogs) / r.revenue) * 100) : 0
        return {
          categoryName: r.categoryName ?? 'Uncategorized',
          revenue:      r.revenue,
          cogs:         r.cogs,
          grossProfit:  r.revenue - r.cogs,
          marginPct:    margin,
          qty:          r.qty,
        }
      })
    }),

  /** Revenue breakdown by payment method (premium: analytics feature required) */
  paymentMethodTrend: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to } = input
      const branchId = scopedBranchId(ctx, input.branchId)
      const rows = await ctx.db
        .select({
          method:  saleInvoices.paymentMethod,
          total:   sql<number>`sum(${saleInvoices.total})`,
          count:   sql<number>`count(*)`,
        })
        .from(saleInvoices)
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          branchId !== undefined ? eq(saleInvoices.branchId, branchId) : undefined,
        ))
        .groupBy(saleInvoices.paymentMethod)
        .orderBy(desc(sql`sum(${saleInvoices.total})`))
      return rows
    }),
})

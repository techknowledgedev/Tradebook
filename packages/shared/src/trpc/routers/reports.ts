import { z } from 'zod'
import { and, gte, lte, desc, sql, eq, isNull, ne, lt } from 'drizzle-orm'
import { router, protectedProcedure, requireFeature } from '../init'
import {
  saleInvoices, purchaseInvoices, expenses,
  saleInvoiceItems, purchaseInvoiceItems,
  products, customers, suppliers, categories,
} from '../../schema/tables'
import { reportDateRangeSchema } from '../../schema/validators'

export const reportsRouter = router({
  /** Dashboard KPIs for a date range */
  dashboard: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to, branchId } = input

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
          // LOW-1: apply branchId filter when provided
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
      const { from, to, limit, branchId } = input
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
          // LOW-1: filter by branch when provided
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
          // LOW-1: filter by branch when provided
          input.branchId !== undefined ? eq(saleInvoices.branchId, input.branchId) : undefined,
        ))
        .groupBy(saleInvoices.invoiceDate)
        .orderBy(saleInvoices.invoiceDate)
    }),

  /** Profit & Loss summary */
  profitAndLoss: protectedProcedure
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const { from, to, branchId } = input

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
          // LOW-1: filter by branch when provided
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
        .where(and(gte(expenses.paidAt, from), lte(expenses.paidAt, to)))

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
      const rows = await ctx.db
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
        })
        .from(saleInvoices)
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          sql`${saleInvoices.status} IN ('confirmed', 'partial')`,
        ))
        .orderBy(saleInvoices.invoiceDate)

      return rows.map((r) => {
        const balance = r.total - r.amountPaid
        const effDate = r.dueDate ?? r.invoiceDate
        const daysOverdue = Math.max(0, Math.floor((Date.parse(today) - Date.parse(effDate)) / 86400000))
        const bucket = daysOverdue === 0 ? 'current' : daysOverdue <= 30 ? '1-30' : daysOverdue <= 60 ? '31-60' : daysOverdue <= 90 ? '61-90' : '90+'
        return { ...r, balance, daysOverdue, bucket }
      })
    }),

  /** Supplier aging — outstanding payables */
  supplierAging: protectedProcedure
    .query(async ({ ctx }) => {
      const today = new Date().toISOString().slice(0, 10)
      const rows = await ctx.db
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
        })
        .from(purchaseInvoices)
        .leftJoin(suppliers, eq(purchaseInvoices.supplierId, suppliers.id))
        .where(and(
          isNull(purchaseInvoices.deletedAt),
          sql`${purchaseInvoices.status} IN ('confirmed', 'partial')`,
        ))
        .orderBy(purchaseInvoices.invoiceDate)

      return rows.map((r) => {
        const balance = r.total - r.amountPaid
        const effDate = r.dueDate ?? r.invoiceDate
        const daysOverdue = Math.max(0, Math.floor((Date.parse(today) - Date.parse(effDate)) / 86400000))
        const bucket = daysOverdue === 0 ? 'current' : daysOverdue <= 30 ? '1-30' : daysOverdue <= 60 ? '31-60' : daysOverdue <= 90 ? '61-90' : '90+'
        return { ...r, balance, daysOverdue, bucket }
      })
    }),

  /** Inventory valuation — current stock × cost price, by category */
  inventoryValuation: protectedProcedure
    .use(requireFeature('gst-filing'))
    .query(async ({ ctx }) => {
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
        .where(and(isNull(products.deletedAt), sql`${products.isActive} = 1`))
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

      const rows = await ctx.db
        .select({
          productName: saleInvoiceItems.productName,
          sku:         saleInvoiceItems.sku,
          taxRate:     saleInvoiceItems.taxRate,
          taxAmount:   sql<number>`sum(${saleInvoiceItems.taxAmount})`,
          lineTotal:   sql<number>`sum(${saleInvoiceItems.lineTotal})`,
          qty:         sql<number>`sum(${saleInvoiceItems.quantity})`,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
          sql`${saleInvoiceItems.taxRate} > 0`,
        ))
        .groupBy(saleInvoiceItems.productName, saleInvoiceItems.sku, saleInvoiceItems.taxRate)
        .orderBy(desc(sql`sum(${saleInvoiceItems.taxAmount})`))

      const totalTax = rows.reduce((s, r) => s + r.taxAmount, 0)
      const totalSales = rows.reduce((s, r) => s + r.lineTotal, 0)

      return { rows, totalTax, totalSales }
    }),

  /** Daily cash register — all money-in/out transactions for a single day */
  dailyCash: protectedProcedure
    .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
    .query(async ({ ctx, input }) => {
      const { date } = input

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
        ))

      const [expRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)`, count: sql<number>`count(*)` })
        .from(expenses)
        .where(eq(expenses.paidAt, date))

      const [purchRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${purchaseInvoices.total}), 0)`, count: sql<number>`count(*)` })
        .from(purchaseInvoices)
        .where(and(isNull(purchaseInvoices.deletedAt), ne(purchaseInvoices.status, 'cancelled'), eq(purchaseInvoices.invoiceDate, date)))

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
        .where(and(isNull(saleInvoices.deletedAt), ne(saleInvoices.status, 'cancelled'), eq(saleInvoices.invoiceDate, date)))
        .orderBy(saleInvoices.id)

      const expTxns = await ctx.db
        .select({
          description: expenses.description,
          amount:      expenses.amount,
          method:      expenses.method,
        })
        .from(expenses)
        .where(eq(expenses.paidAt, date))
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
      // Assets
      const [stockRow] = await ctx.db
        .select({ value: sql<number>`coalesce(sum(cast(${products.quantity} as real) * ${products.costPrice}), 0)` })
        .from(products)
        .where(and(isNull(products.deletedAt), sql`${products.isActive} = 1`))

      const [receivableRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${saleInvoices.total} - ${saleInvoices.amountPaid}), 0)` })
        .from(saleInvoices)
        .where(and(isNull(saleInvoices.deletedAt), sql`${saleInvoices.status} IN ('confirmed','partial')`))

      // Liabilities
      const [payableRow] = await ctx.db
        .select({ total: sql<number>`coalesce(sum(${purchaseInvoices.total} - ${purchaseInvoices.amountPaid}), 0)` })
        .from(purchaseInvoices)
        .where(and(isNull(purchaseInvoices.deletedAt), sql`${purchaseInvoices.status} IN ('confirmed','partial')`))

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
        ))
        .orderBy(saleInvoices.invoiceDate)

      // B2B: invoices to registered businesses (have GSTIN)
      const b2b = invoices
        .filter((i) => i.customerGstin && i.customerGstin.length >= 15)
        .map((i) => ({
          invoiceNo:    i.invoiceNo,
          invoiceDate:  i.invoiceDate,
          customerName: i.customerName ?? 'Unknown',
          gstin:        i.customerGstin ?? '',
          taxableValue: i.total - i.taxAmount,
          taxAmount:    i.taxAmount,
          invoiceValue: i.total,
        }))

      // B2C: invoices to unregistered customers
      const b2c = invoices
        .filter((i) => !i.customerGstin || i.customerGstin.length < 15)
        .map((i) => ({
          invoiceNo:    i.invoiceNo,
          invoiceDate:  i.invoiceDate,
          customerName: i.customerName ?? 'Walk-in',
          taxableValue: i.total - i.taxAmount,
          taxAmount:    i.taxAmount,
          invoiceValue: i.total,
        }))

      // HSN Summary: grouped by HSN code + tax rate
      const hsnRows = await ctx.db
        .select({
          hsnCode:   saleInvoiceItems.hsnCode,
          taxRate:   saleInvoiceItems.taxRate,
          totalQty:  sql<number>`sum(${saleInvoiceItems.quantity})`,
          taxable:   sql<number>`sum(${saleInvoiceItems.lineTotal} - ${saleInvoiceItems.taxAmount})`,
          taxAmt:    sql<number>`sum(${saleInvoiceItems.taxAmount})`,
          lineTotal: sql<number>`sum(${saleInvoiceItems.lineTotal})`,
        })
        .from(saleInvoiceItems)
        .innerJoin(saleInvoices, eq(saleInvoiceItems.invoiceId, saleInvoices.id))
        .where(and(
          isNull(saleInvoices.deletedAt),
          ne(saleInvoices.status, 'cancelled'),
          gte(saleInvoices.invoiceDate, from),
          lte(saleInvoices.invoiceDate, to),
        ))
        .groupBy(saleInvoiceItems.hsnCode, saleInvoiceItems.taxRate)
        .orderBy(saleInvoiceItems.hsnCode)

      const hsnSummary = hsnRows.map((r) => ({
        hsnCode:      r.hsnCode || 'N/A',
        taxRate:      r.taxRate,
        totalQty:     r.totalQty,
        taxableValue: r.taxable,
        cgst:         Math.round(r.taxAmt / 2),
        sgst:         Math.round(r.taxAmt / 2),
        totalTax:     r.taxAmt,
        totalValue:   r.lineTotal,
      }))

      const totalTaxable = invoices.reduce((s, i) => s + i.total - i.taxAmount, 0)
      const totalTax     = invoices.reduce((s, i) => s + i.taxAmount, 0)
      const totalValue   = invoices.reduce((s, i) => s + i.total, 0)

      return {
        period: { from, to },
        summary: { invoiceCount: invoices.length, totalTaxable, totalTax, totalValue },
        b2b,
        b2c,
        hsnSummary,
      }
    }),

  /** Top customers by revenue (premium: analytics feature required) */
  customerRevenue: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema.extend({ limit: z.number().int().min(1).max(50).default(10) }))
    .query(async ({ ctx, input }) => {
      const { from, to, limit } = input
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
        ))
        .groupBy(saleInvoices.paymentMethod)
        .orderBy(desc(sql`sum(${saleInvoices.total})`))
      return rows
    }),
})

import { z } from 'zod'
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm'
import { router, protectedProcedure, requireFeature } from '../init'
import { accountingEntries } from '../../schema/tables'
import { reportDateRangeSchema } from '../../schema/validators'

export type JournalLine = {
  accountCode: string
  accountName: string
  debit?: number
  credit?: number
}

type JournalInput = {
  entryGroupId: string
  entryDate: string
  referenceType: string
  referenceId: number
  branchId?: number | null
  memo?: string
  createdBy?: number | null
  lines: JournalLine[]
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function replaceJournalEntries(db: any, input: JournalInput): Promise<void> {
  const debitTotal = input.lines.reduce((sum, line) => sum + (line.debit ?? 0), 0)
  const creditTotal = input.lines.reduce((sum, line) => sum + (line.credit ?? 0), 0)
  if (debitTotal !== creditTotal) {
    throw new Error(`Unbalanced journal entry ${input.entryGroupId}: debit ${debitTotal}, credit ${creditTotal}`)
  }
  await db.delete(accountingEntries).where(eq(accountingEntries.entryGroupId, input.entryGroupId))
  const lines = input.lines.filter((line) => (line.debit ?? 0) > 0 || (line.credit ?? 0) > 0)
  if (lines.length === 0) return
  await db.insert(accountingEntries).values(lines.map((line) => ({
    entryGroupId:  input.entryGroupId,
    entryDate:     input.entryDate,
    accountCode:   line.accountCode,
    accountName:   line.accountName,
    debit:         line.debit ?? 0,
    credit:        line.credit ?? 0,
    referenceType: input.referenceType,
    referenceId:   input.referenceId,
    branchId:      input.branchId ?? null,
    memo:          input.memo ?? '',
    createdBy:     input.createdBy ?? null,
  })))
}

function cashAccount(method?: string | null): JournalLine {
  if (method === 'bank_transfer' || method === 'cheque') return { accountCode: '1020', accountName: 'Bank' }
  return { accountCode: '1010', accountName: 'Cash' }
}

export function saleJournal(input: {
  invoiceId: number
  invoiceNo: string
  invoiceDate: string
  total: number
  taxAmount: number
  amountPaid: number
  paymentMethod?: string | null
  branchId?: number | null
  createdBy?: number | null
}): JournalInput {
  const cash = cashAccount(input.paymentMethod)
  const receivable = Math.max(0, input.total - input.amountPaid)
  return {
    entryGroupId:  `sale_invoice:${input.invoiceId}`,
    entryDate:     input.invoiceDate,
    referenceType: 'sale_invoice',
    referenceId:   input.invoiceId,
    branchId:      input.branchId,
    memo:          input.invoiceNo,
    createdBy:     input.createdBy,
    lines: [
      { ...cash, debit: input.amountPaid },
      { accountCode: '1100', accountName: 'Accounts Receivable', debit: receivable },
      { accountCode: '4000', accountName: 'Sales Revenue', credit: input.total - input.taxAmount },
      { accountCode: '2100', accountName: 'GST Output Payable', credit: input.taxAmount },
    ],
  }
}

export function purchaseJournal(input: {
  invoiceId: number
  invoiceNo: string
  invoiceDate: string
  total: number
  taxAmount: number
  shippingCost: number
  amountPaid: number
  branchId?: number | null
  createdBy?: number | null
}): JournalInput {
  const payable = Math.max(0, input.total - input.amountPaid)
  return {
    entryGroupId:  `purchase_invoice:${input.invoiceId}`,
    entryDate:     input.invoiceDate,
    referenceType: 'purchase_invoice',
    referenceId:   input.invoiceId,
    branchId:      input.branchId,
    memo:          input.invoiceNo,
    createdBy:     input.createdBy,
    lines: [
      { accountCode: '5000', accountName: 'Purchases / Inventory', debit: input.total - input.taxAmount - input.shippingCost },
      { accountCode: '2200', accountName: 'GST Input Credit', debit: input.taxAmount },
      { accountCode: '5010', accountName: 'Freight Inward', debit: input.shippingCost },
      { accountCode: '1010', accountName: 'Cash', credit: input.amountPaid },
      { accountCode: '2000', accountName: 'Accounts Payable', credit: payable },
    ],
  }
}

export function salePaymentJournal(input: {
  paymentId: number
  paidAt: string
  amount: number
  method?: string | null
  invoiceId: number
  branchId?: number | null
  createdBy?: number | null
}): JournalInput {
  const cash = cashAccount(input.method)
  return {
    entryGroupId:  `payment:sale:${input.paymentId}`,
    entryDate:     input.paidAt,
    referenceType: 'payment',
    referenceId:   input.paymentId,
    branchId:      input.branchId,
    memo:          `Sale invoice #${input.invoiceId}`,
    createdBy:     input.createdBy,
    lines: [
      { ...cash, debit: input.amount },
      { accountCode: '1100', accountName: 'Accounts Receivable', credit: input.amount },
    ],
  }
}

export function purchasePaymentJournal(input: {
  paymentId: number
  paidAt: string
  amount: number
  method?: string | null
  invoiceId: number
  branchId?: number | null
  createdBy?: number | null
}): JournalInput {
  const cash = cashAccount(input.method)
  return {
    entryGroupId:  `payment:purchase:${input.paymentId}`,
    entryDate:     input.paidAt,
    referenceType: 'payment',
    referenceId:   input.paymentId,
    branchId:      input.branchId,
    memo:          `Purchase invoice #${input.invoiceId}`,
    createdBy:     input.createdBy,
    lines: [
      { accountCode: '2000', accountName: 'Accounts Payable', debit: input.amount },
      { ...cash, credit: input.amount },
    ],
  }
}

export const accountingRouter = router({
  list: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema.extend({
      accountCode: z.string().optional(),
      referenceType: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const branchId = ctx.user!.branchId ?? input.branchId
      return ctx.db.select().from(accountingEntries).where(and(
        gte(accountingEntries.entryDate, input.from),
        lte(accountingEntries.entryDate, input.to),
        input.accountCode ? eq(accountingEntries.accountCode, input.accountCode) : undefined,
        input.referenceType ? eq(accountingEntries.referenceType, input.referenceType) : undefined,
        branchId !== undefined ? eq(accountingEntries.branchId, branchId) : undefined,
      )).orderBy(desc(accountingEntries.entryDate), desc(accountingEntries.id))
    }),

  trialBalance: protectedProcedure
    .use(requireFeature('analytics'))
    .input(reportDateRangeSchema)
    .query(async ({ ctx, input }) => {
      const branchId = ctx.user!.branchId ?? input.branchId
      const rows = await ctx.db.select({
        accountCode: accountingEntries.accountCode,
        accountName: accountingEntries.accountName,
        debit: sql<number>`coalesce(sum(${accountingEntries.debit}), 0)`,
        credit: sql<number>`coalesce(sum(${accountingEntries.credit}), 0)`,
      }).from(accountingEntries).where(and(
        gte(accountingEntries.entryDate, input.from),
        lte(accountingEntries.entryDate, input.to),
        branchId !== undefined ? eq(accountingEntries.branchId, branchId) : undefined,
      )).groupBy(accountingEntries.accountCode, accountingEntries.accountName)
      return {
        rows,
        totalDebit: rows.reduce((sum, row) => sum + row.debit, 0),
        totalCredit: rows.reduce((sum, row) => sum + row.credit, 0),
      }
    }),
})

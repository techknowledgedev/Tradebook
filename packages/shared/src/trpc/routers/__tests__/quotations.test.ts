import { describe, it, expect, beforeEach } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { quotationsRouter } from '../quotations'
import { branches, customers, products, productStocks, quotations, users } from '../../../schema/tables'

const lineItem = {
  productId:      1,
  productName:    'Widget',
  sku:            'W-001',
  unit:           'pcs',
  quantity:       3,
  sellingPrice:   1000,
  discountAmount: 0,
  taxRate:        0,
  sortOrder:      0,
}

describe('quotations router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(users).values({
      id:           1,
      username:     'admin',
      passwordHash: 'hash',
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
    await db.insert(products).values({
      id:           1,
      sku:          'W-001',
      name:         'Widget',
      costPrice:    500,
      sellingPrice: 1000,
      quantity:     5,
      createdBy:    1,
    })
  })

  it('updateStatus: reserves stock when accepted and releases when rejected', async () => {
    const caller = quotationsRouter.createCaller(makeCtx(db, OWNER_USER))
    const quote = await caller.create({ quotationDate: '2025-01-15', items: [lineItem] })

    await caller.updateStatus({ id: quote!.id, status: 'accepted' })
    let [product] = await db.select().from(products).where(eq(products.id, 1)).limit(1)
    expect(product!.reservedQty).toBe(3)
    expect(product!.quantity).toBe(5)

    await caller.updateStatus({ id: quote!.id, status: 'rejected' })
    ;[product] = await db.select().from(products).where(eq(products.id, 1)).limit(1)
    expect(product!.reservedQty).toBe(0)
    expect(product!.quantity).toBe(5)
  })

  it('update: rebalances reservation for accepted quotations', async () => {
    const caller = quotationsRouter.createCaller(makeCtx(db, OWNER_USER))
    const quote = await caller.create({ quotationDate: '2025-01-15', items: [lineItem] })
    await caller.updateStatus({ id: quote!.id, status: 'accepted' })

    await caller.update({ id: quote!.id, items: [{ ...lineItem, quantity: 4 }] })

    const [product] = await db.select().from(products).where(eq(products.id, 1)).limit(1)
    expect(product!.reservedQty).toBe(4)
  })

  it('updateStatus: rejects accepted quotation when stock is unavailable', async () => {
    await db.update(products).set({ quantity: 2 }).where(eq(products.id, 1))
    const caller = quotationsRouter.createCaller(makeCtx(db, OWNER_USER))
    const quote = await caller.create({ quotationDate: '2025-01-15', items: [lineItem] })

    await expect(caller.updateStatus({ id: quote!.id, status: 'accepted' }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('convertToInvoice: releases reserved stock, deducts inventory, and updates customer balance', async () => {
    const [customer] = await db.insert(customers).values({ name: 'Acme', openingBalance: 0, balance: 0 }).returning()
    const caller = quotationsRouter.createCaller(makeCtx(db, OWNER_USER))
    const quote = await caller.create({ customerId: customer!.id, quotationDate: '2025-01-15', items: [lineItem] })
    await caller.updateStatus({ id: quote!.id, status: 'accepted' })

    await caller.convertToInvoice({ id: quote!.id, invoiceDate: '2025-01-16', paymentMethod: 'cash' })

    const [product] = await db.select().from(products).where(eq(products.id, 1)).limit(1)
    expect(product!.reservedQty).toBe(0)
    expect(product!.quantity).toBe(2)

    const [updatedCustomer] = await db.select().from(customers).where(eq(customers.id, customer!.id)).limit(1)
    expect(updatedCustomer!.balance).toBe(3000)
  })

  it('updateStatus: reserves and releases branch stock rows', async () => {
    await db.insert(branches).values({ id: 1, name: 'North' })
    await db.update(products).set({ branchId: 1 }).where(eq(products.id, 1))
    await db.insert(productStocks).values({ productId: 1, branchId: 1, quantity: 5, reservedQty: 0 })
    const caller = quotationsRouter.createCaller(makeCtx(db, { ...OWNER_USER, role: 'admin', branchId: 1 }))
    const quote = await caller.create({ quotationDate: '2025-01-15', items: [lineItem] })

    await caller.updateStatus({ id: quote!.id, status: 'accepted' })
    let [stock] = await db.select().from(productStocks).where(and(eq(productStocks.productId, 1), eq(productStocks.branchId, 1))).limit(1)
    expect(stock!.reservedQty).toBe(3)

    await caller.updateStatus({ id: quote!.id, status: 'rejected' })
    ;[stock] = await db.select().from(productStocks).where(and(eq(productStocks.productId, 1), eq(productStocks.branchId, 1))).limit(1)
    expect(stock!.reservedQty).toBe(0)
  })

  it('expireReservations: rejects expired accepted quotes and releases reservations', async () => {
    const caller = quotationsRouter.createCaller(makeCtx(db, OWNER_USER))
    const quote = await caller.create({
      quotationDate: '2025-01-15',
      validUntil: '2025-01-20',
      items: [lineItem],
    })
    await caller.updateStatus({ id: quote!.id, status: 'accepted' })

    const result = await caller.expireReservations({ today: '2025-01-21' })
    expect(result.expired).toBe(1)

    const [product] = await db.select().from(products).where(eq(products.id, 1)).limit(1)
    expect(product!.reservedQty).toBe(0)

    const [updatedQuote] = await db.select().from(quotations).where(eq(quotations.id, quote!.id)).limit(1)
    expect(updatedQuote!.status).toBe('rejected')
  })

  it('list: automatically expires old accepted quotes before returning rows', async () => {
    const caller = quotationsRouter.createCaller(makeCtx(db, OWNER_USER))
    const quote = await caller.create({
      quotationDate: '2000-01-01',
      validUntil: '2000-01-02',
      items: [lineItem],
    })
    await caller.updateStatus({ id: quote!.id, status: 'accepted' })

    const result = await caller.list({ page: 1, perPage: 10 })
    expect(result.rows.find((row) => row.id === quote!.id)?.status).toBe('rejected')

    const [product] = await db.select().from(products).where(eq(products.id, 1)).limit(1)
    expect(product!.reservedQty).toBe(0)
  })
})

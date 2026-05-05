import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { stockTransfersRouter } from '../stock-transfers'
import { branches, inventoryTransactions, products, productStocks, users } from '../../../schema/tables'
import { and, eq } from 'drizzle-orm'
import type { AuthUser } from '../../context'

describe('stock-transfers router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(branches).values([
      { id: 1, name: 'North', isDefault: true },
      { id: 2, name: 'South', isDefault: false },
    ])
    await db.insert(users).values({
      id: 1,
      username: 'admin',
      passwordHash: 'hash',
      displayName: 'Administrator',
      role: 'owner',
      isActive: true,
    })
    await db.insert(products).values([
      { id: 1, sku: 'NORTH-WIDGET', name: 'Widget', costPrice: 100, sellingPrice: 200, quantity: 10, branchId: 1 },
      { id: 2, sku: 'SOUTH-WIDGET', name: 'Widget', costPrice: 100, sellingPrice: 200, quantity: 2, branchId: 2 },
    ])
    await db.insert(productStocks).values([
      { productId: 1, branchId: 1, quantity: 10 },
      { productId: 2, branchId: 2, quantity: 2 },
    ])
  })

  it('create: atomically moves stock between branch stock rows', async () => {
    const caller = stockTransfersRouter.createCaller(makeCtx(db, OWNER_USER))
    const transfer = await caller.create({ productId: 1, fromBranchId: 1, toBranchId: 2, quantity: 3, notes: 'Rebalance' })

    expect(transfer!.id).toBeGreaterThan(0)
    expect(transfer!.fromBranchId).toBe(1)
    expect(transfer!.toBranchId).toBe(2)
    expect(transfer!.fromProductId).toBe(1)
    expect(transfer!.toProductId).toBe(1)

    const [from] = await db.select().from(productStocks).where(and(eq(productStocks.productId, 1), eq(productStocks.branchId, 1))).limit(1)
    const [to] = await db.select().from(productStocks).where(and(eq(productStocks.productId, 1), eq(productStocks.branchId, 2))).limit(1)
    expect(from!.quantity).toBe(7)
    expect(to!.quantity).toBe(3)

    const txns = await db.select().from(inventoryTransactions).where(eq(inventoryTransactions.referenceId, transfer!.id))
    expect(txns.map((t) => t.type).sort()).toEqual(['transfer_in', 'transfer_out'])
  })

  it('create: still supports legacy branch product row transfers and syncs stock rows', async () => {
    const caller = stockTransfersRouter.createCaller(makeCtx(db, OWNER_USER))
    const transfer = await caller.create({ fromProductId: 1, toProductId: 2, quantity: 3, notes: 'Rebalance' })

    expect(transfer!.id).toBeGreaterThan(0)
    expect(transfer!.fromBranchId).toBe(1)
    expect(transfer!.toBranchId).toBe(2)

    const [from] = await db.select().from(products).where(eq(products.id, 1)).limit(1)
    const [to] = await db.select().from(products).where(eq(products.id, 2)).limit(1)
    expect(from!.quantity).toBe(7)
    expect(to!.quantity).toBe(5)

    const [fromStock] = await db.select().from(productStocks).where(and(eq(productStocks.productId, 1), eq(productStocks.branchId, 1))).limit(1)
    const [toStock] = await db.select().from(productStocks).where(and(eq(productStocks.productId, 2), eq(productStocks.branchId, 2))).limit(1)
    expect(fromStock!.quantity).toBe(7)
    expect(toStock!.quantity).toBe(5)

    const txns = await db.select().from(inventoryTransactions).where(eq(inventoryTransactions.referenceId, transfer!.id))
    expect(txns.map((t) => t.type).sort()).toEqual(['transfer_in', 'transfer_out'])
  })

  it('create: blocks branch users from transferring another branch stock out', async () => {
    const branchUser: AuthUser = { ...OWNER_USER, role: 'admin', branchId: 2 }
    const caller = stockTransfersRouter.createCaller(makeCtx(db, branchUser))

    await expect(
      caller.create({ fromProductId: 1, toProductId: 2, quantity: 1 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('create: rejects insufficient stock', async () => {
    const caller = stockTransfersRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(
      caller.create({ productId: 1, fromBranchId: 1, toBranchId: 2, quantity: 99 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })
})

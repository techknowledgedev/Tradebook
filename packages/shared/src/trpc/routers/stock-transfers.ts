import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm'
import { adminProcedure, protectedProcedure, requireFeature, router } from '../init'
import { inventoryTransactions, products, productStocks, stockTransfers } from '../../schema/tables'
import { paginationSchema } from '../../schema/validators'

const createTransferSchema = z.object({
  productId:      z.number().int().positive().optional(),
  fromProductId:  z.number().int().positive().optional(),
  toProductId:    z.number().int().positive().optional(),
  fromBranchId:   z.number().int().positive().optional(),
  toBranchId:     z.number().int().positive().optional(),
  quantity:      z.number().positive().max(1_000_000),
  notes:         z.string().max(1000).optional(),
})

export const stockTransfersRouter = router({
  list: protectedProcedure
    .use(requireFeature('branch-stock'))
    .input(paginationSchema.merge(z.object({
      from: z.string().optional(),
      to:   z.string().optional(),
    })))
    .query(async ({ ctx, input }) => {
      const { page, perPage, from, to } = input
      const offset = (page - 1) * perPage
      const where = and(
        ctx.user!.branchId !== null
          ? sql`(${stockTransfers.fromBranchId} = ${ctx.user!.branchId} OR ${stockTransfers.toBranchId} = ${ctx.user!.branchId})`
          : undefined,
        from ? gte(stockTransfers.createdAt, from) : undefined,
        to ? lte(stockTransfers.createdAt, to) : undefined,
      )

      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(stockTransfers).where(where)
          .orderBy(desc(stockTransfers.createdAt)).limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(stockTransfers).where(where),
      ])

      return { rows, total: countRows[0]?.count ?? 0, page, perPage }
    }),

  create: adminProcedure
    .use(requireFeature('branch-stock'))
    .input(createTransferSchema)
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        if (input.productId !== undefined) {
          if (input.fromBranchId === undefined || input.toBranchId === undefined) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Per-branch transfer requires productId, fromBranchId, and toBranchId' })
          }
          if (input.fromBranchId === input.toBranchId) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Transfer requires different branches' })
          }
          if (ctx.user!.branchId !== null && input.fromBranchId !== ctx.user!.branchId) {
            throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot transfer stock out of another branch' })
          }

          const [product] = await tx.select({ id: products.id, deletedAt: products.deletedAt }).from(products)
            .where(eq(products.id, input.productId)).limit(1)
          if (!product || product.deletedAt) {
            throw new TRPCError({ code: 'NOT_FOUND', message: 'Transfer product not found' })
          }

          const [fromStock] = await tx.select().from(productStocks).where(and(
            eq(productStocks.productId, input.productId),
            eq(productStocks.branchId, input.fromBranchId),
          )).limit(1)
          if (!fromStock || fromStock.quantity - fromStock.reservedQty < input.quantity) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Insufficient available stock for transfer' })
          }

          const [toStock] = await tx.insert(productStocks).values({
            productId: input.productId,
            branchId: input.toBranchId,
            quantity: 0,
          }).onConflictDoUpdate({
            target: [productStocks.productId, productStocks.branchId],
            set: { updatedAt: new Date().toISOString() },
          }).returning()

          const [transfer] = await tx.insert(stockTransfers).values({
            fromProductId: input.productId,
            toProductId:   input.productId,
            fromBranchId:  input.fromBranchId,
            toBranchId:    input.toBranchId,
            quantity:      input.quantity,
            notes:         input.notes,
            createdBy:     ctx.user!.id,
          }).returning()

          const [updatedFromStock] = await tx.update(productStocks)
            .set({ quantity: sql`${productStocks.quantity} - ${input.quantity}`, updatedAt: new Date().toISOString() })
            .where(and(eq(productStocks.productId, input.productId), eq(productStocks.branchId, input.fromBranchId)))
            .returning({ quantity: productStocks.quantity })

          const [updatedToStock] = await tx.update(productStocks)
            .set({ quantity: sql`${productStocks.quantity} + ${input.quantity}`, updatedAt: new Date().toISOString() })
            .where(eq(productStocks.id, toStock!.id))
            .returning({ quantity: productStocks.quantity })

          await tx.update(products)
            .set({ quantity: updatedFromStock?.quantity ?? 0, updatedAt: new Date().toISOString() })
            .where(and(eq(products.id, input.productId), eq(products.branchId, input.fromBranchId)))

          await tx.insert(inventoryTransactions).values([
            {
              productId: input.productId,
              type: 'transfer_out',
              referenceType: 'stock_transfer',
              referenceId: transfer!.id,
              quantity: -input.quantity,
              balanceAfter: updatedFromStock?.quantity ?? 0,
              branchId: input.fromBranchId,
              createdBy: ctx.user!.id,
            },
            {
              productId: input.productId,
              type: 'transfer_in',
              referenceType: 'stock_transfer',
              referenceId: transfer!.id,
              quantity: input.quantity,
              balanceAfter: updatedToStock?.quantity ?? 0,
              branchId: input.toBranchId,
              createdBy: ctx.user!.id,
            },
          ])

          return transfer
        }

        if (input.fromProductId === undefined || input.toProductId === undefined) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Transfer requires productId/fromBranchId/toBranchId or fromProductId/toProductId' })
        }
        if (input.fromProductId === input.toProductId) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Transfer requires two different product rows' })
        }

        const [fromProduct] = await tx.select({
          id: products.id,
          branchId: products.branchId,
          quantity: products.quantity,
          deletedAt: products.deletedAt,
        }).from(products).where(eq(products.id, input.fromProductId)).limit(1)

        const [toProduct] = await tx.select({
          id: products.id,
          branchId: products.branchId,
          quantity: products.quantity,
          deletedAt: products.deletedAt,
        }).from(products).where(eq(products.id, input.toProductId)).limit(1)

        if (!fromProduct || fromProduct.deletedAt || !toProduct || toProduct.deletedAt) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Transfer product not found' })
        }
        if (fromProduct.branchId === null || toProduct.branchId === null) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Both products must belong to a branch' })
        }
        if (fromProduct.branchId === toProduct.branchId) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Transfer requires different branches' })
        }
        if (ctx.user!.branchId !== null && fromProduct.branchId !== ctx.user!.branchId) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot transfer stock out of another branch' })
        }
        if (fromProduct.quantity < input.quantity) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Insufficient stock for transfer' })
        }

        const [transfer] = await tx.insert(stockTransfers).values({
          fromProductId: input.fromProductId,
          toProductId:   input.toProductId,
          fromBranchId:  fromProduct.branchId,
          toBranchId:    toProduct.branchId,
          quantity:      input.quantity,
          notes:         input.notes,
          createdBy:     ctx.user!.id,
        }).returning()

        const [updatedFrom] = await tx.update(products)
          .set({ quantity: sql`${products.quantity} - ${input.quantity}`, updatedAt: new Date().toISOString() })
          .where(eq(products.id, input.fromProductId))
          .returning({ quantity: products.quantity })

        const [updatedTo] = await tx.update(products)
          .set({ quantity: sql`${products.quantity} + ${input.quantity}`, updatedAt: new Date().toISOString() })
          .where(eq(products.id, input.toProductId))
          .returning({ quantity: products.quantity })

        await tx.insert(productStocks).values({
          productId: input.fromProductId,
          branchId: fromProduct.branchId,
          quantity: updatedFrom?.quantity ?? 0,
        }).onConflictDoUpdate({
          target: [productStocks.productId, productStocks.branchId],
          set: { quantity: updatedFrom?.quantity ?? 0, updatedAt: new Date().toISOString() },
        })
        await tx.insert(productStocks).values({
          productId: input.toProductId,
          branchId: toProduct.branchId,
          quantity: updatedTo?.quantity ?? 0,
        }).onConflictDoUpdate({
          target: [productStocks.productId, productStocks.branchId],
          set: { quantity: updatedTo?.quantity ?? 0, updatedAt: new Date().toISOString() },
        })

        await tx.insert(inventoryTransactions).values([
          {
            productId: input.fromProductId,
            type: 'transfer_out',
            referenceType: 'stock_transfer',
            referenceId: transfer!.id,
            quantity: -input.quantity,
            balanceAfter: updatedFrom?.quantity ?? 0,
            branchId: fromProduct.branchId,
            createdBy: ctx.user!.id,
          },
          {
            productId: input.toProductId,
            type: 'transfer_in',
            referenceType: 'stock_transfer',
            referenceId: transfer!.id,
            quantity: input.quantity,
            balanceAfter: updatedTo?.quantity ?? 0,
            branchId: toProduct.branchId,
            createdBy: ctx.user!.id,
          },
        ])

        return transfer
      })
    }),
})

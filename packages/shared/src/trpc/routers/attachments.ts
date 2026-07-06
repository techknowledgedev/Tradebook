import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { and, desc, eq, sql } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import { attachments, auditLogs } from '../../schema/tables'

/**
 * Record attachments — bill images / receipts stored as blobs on
 * purchase invoices, expenses, and sale invoices. Files travel over tRPC
 * as base64 data URLs (same convention as the settings business logo).
 */

const entitySchema = z.enum(['purchase_invoice', 'expense', 'sale_invoice'])

const MAX_BYTES        = 2 * 1024 * 1024 // 2 MB
const MAX_PER_ENTITY   = 5
const ALLOWED_MIMES    = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])

function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl)
  if (!match) return null
  try {
    const binary = atob(match[2]!)
    const bytes  = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return { mime: match[1]!, bytes }
  } catch {
    return null
  }
}

function bytesToDataUrl(mime: string, blob: unknown): string {
  const bytes = blob instanceof Uint8Array ? blob : new Uint8Array(blob as ArrayBuffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!)
  return `data:${mime};base64,${btoa(binary)}`
}

export const attachmentsRouter = router({
  list: protectedProcedure
    .input(z.object({ entity: entitySchema, entityId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.select({
        id:        attachments.id,
        filename:  attachments.filename,
        mimeType:  attachments.mimeType,
        size:      attachments.size,
        createdAt: attachments.createdAt,
      }).from(attachments)
        .where(and(eq(attachments.entity, input.entity), eq(attachments.entityId, input.entityId)))
        .orderBy(desc(attachments.createdAt))
    }),

  get: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db.select().from(attachments).where(eq(attachments.id, input.id)).limit(1)
      if (!row) return null
      return {
        id:         row.id,
        filename:   row.filename,
        mimeType:   row.mimeType,
        dataBase64: bytesToDataUrl(row.mimeType, row.data),
      }
    }),

  upload: protectedProcedure
    .input(z.object({
      entity:     entitySchema,
      entityId:   z.number().int().positive(),
      filename:   z.string().trim().min(1).max(200),
      dataBase64: z.string().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const parsed = dataUrlToBytes(input.dataBase64)
      if (!parsed) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid file data' })
      if (!ALLOWED_MIMES.has(parsed.mime)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Only PNG, JPEG, WebP images and PDF files are allowed' })
      }
      if (parsed.bytes.length > MAX_BYTES) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Attachment too large (max 2 MB)' })
      }
      const [countRow] = await ctx.db.select({ count: sql<number>`count(*)` }).from(attachments)
        .where(and(eq(attachments.entity, input.entity), eq(attachments.entityId, input.entityId)))
      if ((countRow?.count ?? 0) >= MAX_PER_ENTITY) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: `Maximum ${MAX_PER_ENTITY} attachments per record` })
      }

      const [row] = await ctx.db.insert(attachments).values({
        entity:    input.entity,
        entityId:  input.entityId,
        filename:  input.filename,
        mimeType:  parsed.mime,
        size:      parsed.bytes.length,
        data:      parsed.bytes,
        createdBy: ctx.user.id,
      }).returning({
        id:        attachments.id,
        filename:  attachments.filename,
        mimeType:  attachments.mimeType,
        size:      attachments.size,
        createdAt: attachments.createdAt,
      })

      await ctx.db.insert(auditLogs).values({
        userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '',
        action: 'create', entity: 'attachment', entityId: row!.id,
        newData: JSON.stringify({ on: `${input.entity}:${input.entityId}`, filename: input.filename, size: parsed.bytes.length }),
      })
      return row
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db.select({
        id: attachments.id, entity: attachments.entity, entityId: attachments.entityId, filename: attachments.filename,
      }).from(attachments).where(eq(attachments.id, input.id)).limit(1)
      if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Attachment not found' })

      await ctx.db.delete(attachments).where(eq(attachments.id, input.id))
      await ctx.db.insert(auditLogs).values({
        userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '',
        action: 'delete', entity: 'attachment', entityId: input.id,
        oldData: JSON.stringify({ on: `${existing.entity}:${existing.entityId}`, filename: existing.filename }),
      })
      return { success: true }
    }),
})

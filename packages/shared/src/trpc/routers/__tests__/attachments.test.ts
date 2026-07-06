import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { attachmentsRouter } from '../attachments'
import { users } from '../../../schema/tables'

function pngDataUrl(bytes = 32): string {
  const data = new Uint8Array(bytes).fill(65)
  let binary = ''
  for (const b of data) binary += String.fromCharCode(b)
  return `data:image/png;base64,${btoa(binary)}`
}

describe('attachments router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    // audit-log inserts reference users(id) — seed the OWNER_USER row
    await db.insert(users).values({ id: 1, username: 'admin', passwordHash: 'x', displayName: 'Administrator', role: 'owner' })
  })

  it('upload + list + get roundtrip', async () => {
    const caller = attachmentsRouter.createCaller(makeCtx(db, OWNER_USER))
    const uploaded = await caller.upload({
      entity: 'expense', entityId: 42, filename: 'receipt.png', dataBase64: pngDataUrl(64),
    })
    expect(uploaded!.filename).toBe('receipt.png')
    expect(uploaded!.size).toBe(64)

    const list = await caller.list({ entity: 'expense', entityId: 42 })
    expect(list).toHaveLength(1)
    expect(list[0]!.mimeType).toBe('image/png')

    const full = await caller.get({ id: uploaded!.id })
    expect(full!.dataBase64.startsWith('data:image/png;base64,')).toBe(true)
    // list is scoped per entity
    expect(await caller.list({ entity: 'expense', entityId: 43 })).toHaveLength(0)
  })

  it('rejects disallowed mime types', async () => {
    const caller = attachmentsRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(caller.upload({
      entity: 'expense', entityId: 1, filename: 'evil.exe',
      dataBase64: `data:application/x-msdownload;base64,${btoa('MZ')}`,
    })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('rejects files over 2 MB', async () => {
    const caller = attachmentsRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(caller.upload({
      entity: 'expense', entityId: 1, filename: 'huge.png', dataBase64: pngDataUrl(2 * 1024 * 1024 + 1),
    })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  it('caps attachments at 5 per record', async () => {
    const caller = attachmentsRouter.createCaller(makeCtx(db, OWNER_USER))
    for (let i = 0; i < 5; i++) {
      await caller.upload({ entity: 'purchase_invoice', entityId: 7, filename: `bill-${i}.png`, dataBase64: pngDataUrl() })
    }
    await expect(caller.upload({
      entity: 'purchase_invoice', entityId: 7, filename: 'one-too-many.png', dataBase64: pngDataUrl(),
    })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    // a different record is unaffected
    await expect(caller.upload({
      entity: 'purchase_invoice', entityId: 8, filename: 'ok.png', dataBase64: pngDataUrl(),
    })).resolves.toBeTruthy()
  })

  it('delete removes the attachment', async () => {
    const caller = attachmentsRouter.createCaller(makeCtx(db, OWNER_USER))
    const uploaded = await caller.upload({ entity: 'sale_invoice', entityId: 3, filename: 'proof.png', dataBase64: pngDataUrl() })
    await caller.delete({ id: uploaded!.id })
    expect(await caller.list({ entity: 'sale_invoice', entityId: 3 })).toHaveLength(0)
    await expect(caller.delete({ id: uploaded!.id })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

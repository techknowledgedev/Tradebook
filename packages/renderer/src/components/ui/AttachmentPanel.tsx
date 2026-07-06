import { useRef, useState } from 'react'
import { Paperclip, Trash2, Eye, Upload } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { fmtDate } from '@tradebook/shared'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Spinner from '@/components/ui/Spinner'

const MAX_BYTES = 2 * 1024 * 1024

interface AttachmentPanelProps {
  entity:   'purchase_invoice' | 'expense' | 'sale_invoice'
  entityId: number
}

/** Bill images / receipts attached to a record (max 5 × 2 MB, images + PDF). */
export default function AttachmentPanel({ entity, entityId }: AttachmentPanelProps) {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const fileRef  = useRef<HTMLInputElement>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)

  const { data: files = [], isLoading } = trpc.attachments.list.useQuery({ entity, entityId })

  const upload = trpc.attachments.upload.useMutation({
    onSuccess: () => { utils.attachments.list.invalidate({ entity, entityId }); addToast({ type: 'success', title: 'Attachment added' }) },
    onError:   (e) => addToast({ type: 'error', title: 'Upload failed', message: e.message }),
  })
  const remove = trpc.attachments.delete.useMutation({
    onSuccess: () => { utils.attachments.list.invalidate({ entity, entityId }); setDeleteId(null) },
    onError:   (e) => { addToast({ type: 'error', title: 'Delete failed', message: e.message }); setDeleteId(null) },
  })
  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_BYTES) { addToast({ type: 'error', title: 'File too large', message: 'Max 2 MB per attachment.' }); return }
    const reader = new FileReader()
    reader.onload = (ev) => {
      const dataBase64 = ev.target?.result as string
      upload.mutate({ entity, entityId, filename: file.name, dataBase64 })
    }
    reader.readAsDataURL(file)
  }

  const view = async (id: number) => {
    const result = await utils.attachments.get.fetch({ id })
    if (!result) { addToast({ type: 'error', title: 'Attachment not found' }); return }
    // Convert the data URL to a Blob URL so the browser/Electron viewer opens it
    const [meta, b64] = result.dataBase64.split(',', 2)
    const mime   = /^data:([^;]+);/.exec(meta ?? '')?.[1] ?? 'application/octet-stream'
    const binary = atob(b64 ?? '')
    const bytes  = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }))
    window.open(blobUrl, '_blank')
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000)
  }

  return (
    <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-300 flex items-center gap-2">
          <Paperclip size={14} /> Attachments ({files.length}/5)
        </p>
        <button
          onClick={() => fileRef.current?.click()}
          disabled={files.length >= 5 || upload.isPending}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-lg disabled:opacity-40 transition-colors"
        >
          {upload.isPending ? <Spinner size={12} /> : <Upload size={12} />} Add file
        </button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={onPickFile} />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-3"><Spinner size={16} /></div>
      ) : files.length === 0 ? (
        <p className="text-xs text-slate-500">No attachments. Add bill photos or PDF receipts (max 5 × 2 MB).</p>
      ) : (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between bg-slate-700/40 border border-slate-600/40 rounded-lg px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="text-slate-200 truncate">{f.filename}</p>
                <p className="text-[11px] text-slate-500">{(f.size / 1024).toFixed(0)} KB · {fmtDate(f.createdAt)}</p>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0 ml-3">
                <button
                  title="View / download"
                  onClick={() => void view(f.id)}
                  className="p-1.5 rounded-lg bg-slate-600/60 hover:bg-slate-500 text-slate-200 transition-colors"
                >
                  <Eye size={13} />
                </button>
                <button
                  title="Delete attachment"
                  onClick={() => setDeleteId(f.id)}
                  className="p-1.5 rounded-lg bg-rose-900/30 hover:bg-rose-900/50 text-rose-400 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title="Delete attachment?"
        message="The file will be permanently removed from this record."
        onConfirm={() => deleteId !== null && remove.mutate({ id: deleteId })}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  )
}

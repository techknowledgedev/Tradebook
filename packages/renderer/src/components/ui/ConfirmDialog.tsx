import Modal from './Modal'
import Spinner from './Spinner'

interface ConfirmDialogProps {
  open:         boolean
  onConfirm:    () => void
  onCancel:     () => void
  title?:       string
  message?:     string
  confirmLabel?: string
  loading?:     boolean
}

export default function ConfirmDialog({
  open, onConfirm, onCancel,
  title        = 'Are you sure?',
  message      = 'This action cannot be undone.',
  confirmLabel = 'Delete',
  loading      = false,
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <p className="text-slate-300 text-sm mb-6">{message}</p>
      <div className="flex gap-3 justify-end">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-500 rounded-lg disabled:opacity-50 flex items-center gap-2 transition-colors"
        >
          {loading && <Spinner size={14} />}
          {loading ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

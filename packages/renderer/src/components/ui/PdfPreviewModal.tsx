import { useEffect, useState } from 'react'
import { Printer, FileDown, X } from 'lucide-react'
import Modal from './Modal'
import Spinner from './Spinner'
import { printPdfDataUri } from '@/utils/printPdf'
import { pdfDataUriToImages } from '@/utils/pdfToImages'
import { useUIStore } from '@/stores/ui.store'

interface PdfPreviewModalProps {
  open:      boolean
  onClose:   () => void
  title:     string
  /** PDF as a data URI (jsPDF output 'datauristring'). Null while generating. */
  dataUri:   string | null
  /** Suggested filename for the Download button, e.g. "INV-00042.pdf" */
  filename:  string
  /** Saved printer name for silent desktop printing */
  printerName?: string
  /** Hide the Download button (e.g. when the data-export feature is not licensed) */
  allowDownload?: boolean
}

/**
 * In-app PDF preview: the pages are rasterised with pdf.js and shown as plain
 * images on white sheets — the exact pixels that will print. (The Chromium PDF
 * viewer is deliberately not used: it rejects jsPDF data URIs and draws its
 * own gray chrome.)
 */
export default function PdfPreviewModal({
  open, onClose, title, dataUri, filename, printerName, allowDownload = true,
}: PdfPreviewModalProps) {
  const addToast = useUIStore((s) => s.addToast)
  const [printing, setPrinting] = useState(false)
  const [pages, setPages] = useState<string[] | null>(null)
  const [renderError, setRenderError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !dataUri) { setPages(null); setRenderError(null); return }
    let cancelled = false
    setPages(null)
    setRenderError(null)
    pdfDataUriToImages(dataUri)
      .then((result) => { if (!cancelled) setPages(result.images) })
      .catch((err: unknown) => { if (!cancelled) setRenderError(err instanceof Error ? err.message : String(err)) })
    return () => { cancelled = true }
  }, [open, dataUri])

  const handlePrint = async () => {
    if (!dataUri) return
    setPrinting(true)
    const result = await printPdfDataUri(dataUri, printerName)
    setPrinting(false)
    if (!result.success) {
      addToast({ type: 'error', title: 'Print failed', message: result.error })
    }
  }

  const handleDownload = () => {
    if (!dataUri) return
    const a = document.createElement('a')
    a.href = dataUri
    a.download = filename
    a.click()
  }

  return (
    <Modal open={open} onClose={onClose} title={title} size="2xl">
      <div className="space-y-3">
        <div className="rounded-lg border border-slate-700 bg-slate-950/60 overflow-y-auto p-4" style={{ height: '65vh' }}>
          {renderError ? (
            <div className="flex items-center justify-center h-full text-sm text-red-400">
              Could not render preview: {renderError}
            </div>
          ) : pages ? (
            <div className="flex flex-col items-center gap-4">
              {pages.map((src, i) => (
                <img
                  key={i}
                  src={src}
                  alt={`Page ${i + 1}`}
                  className="w-full max-w-3xl bg-white rounded shadow-lg"
                />
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center h-full"><Spinner size={28} /></div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">
            <X size={14} /> Close
          </button>
          {allowDownload && (
            <button onClick={handleDownload} disabled={!dataUri}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors disabled:opacity-50">
              <FileDown size={14} /> Download
            </button>
          )}
          <button onClick={handlePrint} disabled={!dataUri || printing}
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors disabled:opacity-50">
            {printing ? <Spinner size={14} /> : <Printer size={14} />} Print
          </button>
        </div>
      </div>
    </Modal>
  )
}

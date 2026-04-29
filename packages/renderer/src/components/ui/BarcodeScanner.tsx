import { useEffect, useRef, useState } from 'react'
import { BrowserMultiFormatReader } from '@zxing/browser'
import { NotFoundException } from '@zxing/library'
import { X, Camera, AlertCircle, Loader2 } from 'lucide-react'

interface BarcodeScannerProps {
  /** Called with the scanned barcode string when a code is detected */
  onScan:  (code: string) => void
  /** Called when the user closes the scanner without scanning */
  onClose: () => void
}

/**
 * Camera-based barcode scanner modal using @zxing/browser.
 * Streams from the default camera and calls onScan() on the first successful decode.
 */
export default function BarcodeScanner({ onScan, onClose }: BarcodeScannerProps) {
  const videoRef   = useRef<HTMLVideoElement>(null)
  const readerRef  = useRef<BrowserMultiFormatReader | null>(null)
  const [error, setError]     = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!videoRef.current) return

    const reader = new BrowserMultiFormatReader()
    readerRef.current = reader

    let stopped = false

    reader.decodeFromVideoDevice(undefined, videoRef.current, (result, err) => {
      if (stopped) return

      if (result) {
        stopped = true
        onScan(result.getText())
        return
      }

      if (err && !(err instanceof NotFoundException)) {
        // NotFoundException is normal — it fires every frame when no barcode is visible
        setError('Could not access camera. Please allow camera permission.')
        setLoading(false)
      }
    }).then(() => {
      if (!stopped) setLoading(false)
    }).catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg.includes('Permission') || msg.includes('allowed')
        ? 'Camera permission denied. Please allow camera access and try again.'
        : 'Could not start camera scanner.')
      setLoading(false)
    })

    return () => {
      stopped = true
      BrowserMultiFormatReader.releaseAllStreams()
    }
  }, [onScan])

  return (
    // Backdrop
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="relative w-full max-w-sm mx-4 rounded-2xl overflow-hidden bg-slate-900 border border-slate-700 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <Camera size={16} className="text-indigo-400" />
            Barcode Scanner
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Camera view */}
        <div className="relative bg-black aspect-[4/3]">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            muted
            playsInline
          />

          {/* Scan frame overlay */}
          {!error && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-48 h-32 relative">
                <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-indigo-400 rounded-tl" />
                <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-indigo-400 rounded-tr" />
                <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-indigo-400 rounded-bl" />
                <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-indigo-400 rounded-br" />
                {/* Scan line animation */}
                <div className="absolute inset-x-0 top-1/2 h-0.5 bg-indigo-400/60 animate-pulse" />
              </div>
            </div>
          )}

          {/* Loading state */}
          {loading && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60">
              <Loader2 size={28} className="animate-spin text-indigo-400" />
              <p className="text-xs text-slate-400">Starting camera…</p>
            </div>
          )}

          {/* Error state */}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center">
              <AlertCircle size={28} className="text-red-400" />
              <p className="text-sm text-slate-300">{error}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-800 text-center">
          <p className="text-xs text-slate-500">
            Point the camera at a barcode or QR code — it will be captured automatically.
          </p>
        </div>
      </div>
    </div>
  )
}

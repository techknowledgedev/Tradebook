import { useEffect, useMemo, useState } from 'react'
import { Tags } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import Modal from '@/components/ui/Modal'
import { generateLabelSheetPdf, type LabelItem, type LabelPreset } from '@/utils/labelPdf'

export interface LabelProduct {
  id:           number
  sku:          string
  barcode?:     string | null
  name:         string
  sellingPrice: number          // paisa
  mrp?:         number | null   // paisa
}

interface LabelPrintModalProps {
  open:     boolean
  onClose:  () => void
  products: LabelProduct[]
}

const PRESET_INFO: Record<LabelPreset, { label: string; hint: string }> = {
  '65up': { label: '65-up (Avery L7651)', hint: '5 × 13 · 38.1 × 21.2 mm' },
  '40up': { label: '40-up',               hint: '4 × 10 · 52.5 × 29.7 mm' },
}

export default function LabelPrintModal({ open, onClose, products }: LabelPrintModalProps) {
  const addToast = useUIStore((s) => s.addToast)
  const { data: settings } = trpc.settings.get.useQuery()
  const currSym = settings?.currencySymbol ?? '₹'

  const [preset, setPreset]   = useState<LabelPreset>('65up')
  const [useMrp, setUseMrp]   = useState(false)
  const [copies, setCopies]   = useState<Record<number, number>>({})

  // Reset copies to 1 per product each time the modal opens
  useEffect(() => {
    if (open) setCopies(Object.fromEntries(products.map((p) => [p.id, 1])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const totalLabels = useMemo(
    () => products.reduce((sum, p) => sum + Math.max(0, Math.floor(copies[p.id] ?? 0)), 0),
    [products, copies],
  )

  const priceOf = (p: LabelProduct): number =>
    useMrp && (p.mrp ?? 0) > 0 ? (p.mrp as number) : p.sellingPrice

  const fmtPrice = (paisa: number): string =>
    (paisa / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  const handleGenerate = () => {
    const items: LabelItem[] = products
      .map((p) => ({
        name:       p.name,
        code:       (p.barcode && p.barcode.trim()) || p.sku,
        priceLabel: fmtPrice(priceOf(p)),
        copies:     Math.max(0, Math.floor(copies[p.id] ?? 0)),
      }))
      .filter((i) => i.copies > 0)
    if (items.length === 0) {
      addToast({ type: 'error', title: 'No labels selected', message: 'Set copies to at least 1 for one or more products.' })
      return
    }
    try {
      generateLabelSheetPdf(items, { preset, currencySymbol: currSym })
      addToast({ type: 'success', title: `Generated ${totalLabels} label${totalLabels !== 1 ? 's' : ''}` })
      onClose()
    } catch (err) {
      addToast({ type: 'error', title: 'Label generation failed', message: err instanceof Error ? err.message : 'Could not generate the label sheet.' })
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Print Barcode Labels" size="lg">
      <div className="space-y-4">
        {/* Options */}
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Sheet preset</label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as LabelPreset)}
              className="text-sm bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {(Object.keys(PRESET_INFO) as LabelPreset[]).map((p) => (
                <option key={p} value={p}>{PRESET_INFO[p].label} — {PRESET_INFO[p].hint}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Price shown</label>
            <div className="flex rounded-lg border border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setUseMrp(false)}
                className={`px-3 py-2 text-sm font-medium transition-colors ${!useMrp ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
              >
                Selling Price
              </button>
              <button
                type="button"
                onClick={() => setUseMrp(true)}
                className={`px-3 py-2 text-sm font-medium transition-colors ${useMrp ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}
              >
                MRP
              </button>
            </div>
          </div>
          <p className="ml-auto text-sm text-slate-400 pb-2">{totalLabels} label{totalLabels !== 1 ? 's' : ''}</p>
        </div>

        {useMrp && (
          <p className="text-xs text-slate-500">Products without an MRP fall back to their selling price.</p>
        )}

        {/* Product list */}
        <div className="rounded-lg border border-slate-800 overflow-auto max-h-72">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 border-b border-slate-800 sticky top-0">
              <tr>
                <th className="text-left px-3 py-2 font-medium text-slate-400">Product</th>
                <th className="text-left px-3 py-2 font-medium text-slate-400">Code</th>
                <th className="text-right px-3 py-2 font-medium text-slate-400">Price</th>
                <th className="text-right px-3 py-2 font-medium text-slate-400 w-24">Copies</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {products.length === 0 && (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">No products loaded</td></tr>
              )}
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="px-3 py-2">
                    <p className="text-white">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.sku}</p>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-slate-400">
                    {(p.barcode && p.barcode.trim()) || p.sku}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-300">
                    {currSym} {fmtPrice(priceOf(p))}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={copies[p.id] ?? 1}
                      onChange={(e) => {
                        const v = Math.max(0, Math.floor(Number(e.target.value) || 0))
                        setCopies((c) => ({ ...c, [p.id]: v }))
                      }}
                      className="input w-20 text-right"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-slate-500">Labels use the product barcode when set, otherwise the SKU. Set copies to 0 to skip a product.</p>

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={totalLabels === 0}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
          >
            <Tags size={14} /> Generate PDF
          </button>
        </div>
      </div>
    </Modal>
  )
}

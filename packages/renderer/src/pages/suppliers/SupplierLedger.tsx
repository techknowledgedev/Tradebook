import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { trpc } from '@/trpc'
import { formatCurrency, fmtDate } from '@tradebook/shared'
import Badge, { statusVariant } from '@/components/ui/Badge'
import Spinner from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'

export default function SupplierLedger() {
  const { id } = useParams<{ id: string }>()
  const navigate   = useNavigate()
  const supplierId = parseInt(id ?? '0', 10)

  const { data: supplier, isLoading: loadingSupp } = trpc.suppliers.byId.useQuery(
    { id: supplierId }, { enabled: supplierId > 0 },
  )
  const { data, isLoading: loadingInv } = trpc.purchaseInvoices.list.useQuery(
    { page: 1, perPage: 100, search: '', sortBy: 'invoiceDate', sortDir: 'desc', supplierId },
    { enabled: supplierId > 0 },
  )

  const invoices = data?.rows ?? []
  const totalBilled  = invoices.reduce((s, r) => s + r.total, 0)
  const totalPaid    = invoices.reduce((s, r) => s + r.amountPaid, 0)
  const outstanding  = totalBilled - totalPaid

  if (loadingSupp || loadingInv) return <div className="flex items-center justify-center h-64"><Spinner size={32} /></div>
  if (!supplier) return <div className="p-6 text-slate-400">Supplier not found.</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/suppliers')} className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"><ArrowLeft size={18} /></button>
        <div>
          <h2 className="text-xl font-bold text-white">{supplier.name}</h2>
          <p className="text-sm text-slate-400">Supplier Ledger</p>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Total Purchased', value: formatCurrency(totalBilled, 'Rs.'), color: 'text-white' },
          { label: 'Total Paid', value: formatCurrency(totalPaid, 'Rs.'), color: 'text-emerald-400' },
          { label: 'Outstanding', value: formatCurrency(outstanding, 'Rs.'), color: outstanding > 0 ? 'text-amber-400' : 'text-slate-400' },
        ].map((s) => (
          <div key={s.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wide">{s.label}</p>
            <p className={`text-lg font-bold tabular-nums mt-1 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Supplier info */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-2 gap-3 text-sm">
        {supplier.phone && <div><span className="text-slate-400">Phone: </span><span className="text-slate-200">{supplier.phone}</span></div>}
        {supplier.email && <div><span className="text-slate-400">Email: </span><span className="text-slate-200">{supplier.email}</span></div>}
        {supplier.address && <div className="col-span-2"><span className="text-slate-400">Address: </span><span className="text-slate-200">{supplier.address}</span></div>}
      </div>

      {/* Invoice list */}
      {invoices.length === 0 ? (
        <EmptyState title="No invoices" message="No purchase invoices found for this supplier." />
      ) : (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Invoice #</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Date</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Supplier Ref</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Total</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Paid</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Balance</th>
                <th className="text-center px-4 py-3 font-medium text-slate-400">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-900/50">
                  <td className="px-4 py-3">
                    <Link to={`/purchases/${inv.id}`} className="font-mono text-xs text-indigo-400 hover:text-indigo-300">{inv.invoiceNo}</Link>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{fmtDate(inv.invoiceDate)}</td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{inv.supplierRef || '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium text-white">{formatCurrency(inv.total, 'Rs.')}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-400">{formatCurrency(inv.amountPaid, 'Rs.')}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-amber-400">{formatCurrency(inv.total - inv.amountPaid, 'Rs.')}</td>
                  <td className="px-4 py-3 text-center"><Badge label={inv.status} variant={statusVariant(inv.status)} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-900 border-t border-slate-800">
              <tr>
                <td colSpan={3} className="px-4 py-3 text-slate-400 text-sm">{invoices.length} invoice{invoices.length !== 1 ? 's' : ''}</td>
                <td className="px-4 py-3 text-right font-bold text-white tabular-nums">{formatCurrency(totalBilled, 'Rs.')}</td>
                <td className="px-4 py-3 text-right font-bold text-emerald-400 tabular-nums">{formatCurrency(totalPaid, 'Rs.')}</td>
                <td className="px-4 py-3 text-right font-bold text-amber-400 tabular-nums">{formatCurrency(outstanding, 'Rs.')}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

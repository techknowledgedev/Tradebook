import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Clock3 } from 'lucide-react'
import { trpc } from '@/trpc'
import { formatCurrency, fmtDate } from '@tradebook/shared'
import Badge, { statusVariant } from '@/components/ui/Badge'
import Spinner from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'

export default function CustomerLedger() {
  const { id } = useParams<{ id: string }>()
  const navigate   = useNavigate()
  const customerId = parseInt(id ?? '0', 10)

  const { data: customer, isLoading: loadingCust } = trpc.customers.byId.useQuery(
    { id: customerId }, { enabled: customerId > 0 },
  )
  const { data, isLoading: loadingInv } = trpc.saleInvoices.list.useQuery(
    { page: 1, perPage: 100, search: '', sortBy: 'invoiceDate', sortDir: 'desc', customerId },
    { enabled: customerId > 0 },
  )
  const { data: timeline = [], isLoading: loadingTimeline } = trpc.auditLogs.customerTimeline.useQuery(
    { customerId },
    { enabled: customerId > 0 },
  )

  const invoices = data?.rows ?? []
  const totalBilled  = invoices.reduce((s, r) => s + r.total, 0)
  const totalPaid    = invoices.reduce((s, r) => s + r.amountPaid, 0)
  const outstanding  = totalBilled - totalPaid

  if (loadingCust || loadingInv) return <div className="flex items-center justify-center h-64"><Spinner size={32} /></div>
  if (!customer) return <div className="p-6 text-slate-400">Customer not found.</div>

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/customers')} className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"><ArrowLeft size={18} /></button>
        <div>
          <h2 className="text-xl font-bold text-white">{customer.name}</h2>
          <p className="text-sm text-slate-400">Customer Ledger</p>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Total Billed', value: formatCurrency(totalBilled, '₹'), color: 'text-white' },
          { label: 'Total Paid', value: formatCurrency(totalPaid, '₹'), color: 'text-emerald-400' },
          { label: 'Outstanding', value: formatCurrency(outstanding, '₹'), color: outstanding > 0 ? 'text-amber-400' : 'text-slate-400' },
        ].map((s) => (
          <div key={s.label} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wide">{s.label}</p>
            <p className={`text-lg font-bold tabular-nums mt-1 ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Customer info */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-2 gap-3 text-sm">
        {customer.phone && <div><span className="text-slate-400">Phone: </span><span className="text-slate-200">{customer.phone}</span></div>}
        {customer.email && <div><span className="text-slate-400">Email: </span><span className="text-slate-200">{customer.email}</span></div>}
        {customer.address && <div className="col-span-2"><span className="text-slate-400">Address: </span><span className="text-slate-200">{customer.address}</span></div>}
      </div>

      {/* Timeline */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-4">
          <Clock3 size={16} className="text-indigo-400" />
          <h3 className="text-sm font-semibold text-white">Activity Timeline</h3>
        </div>
        {loadingTimeline ? (
          <div className="py-6 flex justify-center"><Spinner size={20} /></div>
        ) : timeline.length === 0 ? (
          <p className="text-sm text-slate-500 py-2">No activity recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {timeline.slice(0, 12).map((item) => (
              <div key={item.id} className="flex gap-3">
                <span className={`mt-1 h-2 w-2 rounded-full shrink-0 ${item.type === 'payment' ? 'bg-emerald-400' : item.type === 'return' ? 'bg-amber-400' : item.type === 'customer' ? 'bg-indigo-400' : 'bg-slate-400'}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-slate-200 truncate">{item.title}</p>
                    {item.amount !== undefined && <span className="text-xs tabular-nums text-slate-400 shrink-0">{formatCurrency(item.amount, '₹')}</span>}
                  </div>
                  <p className="text-xs text-slate-500">{fmtDate(item.createdAt)}{item.user ? ` · ${item.user}` : ''}{item.description ? ` · ${item.description}` : ''}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Invoice list */}
      {invoices.length === 0 ? (
        <EmptyState title="No invoices" message="No sales found for this customer." />
      ) : (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Invoice #</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Date</th>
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
                    <Link to={`/sales/${inv.id}`} className="font-mono text-xs text-indigo-400 hover:text-indigo-300">{inv.invoiceNo}</Link>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{fmtDate(inv.invoiceDate)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium text-white">{formatCurrency(inv.total, '₹')}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-400">{formatCurrency(inv.amountPaid, '₹')}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-amber-400">{formatCurrency(inv.total - inv.amountPaid, '₹')}</td>
                  <td className="px-4 py-3 text-center"><Badge label={inv.status} variant={statusVariant(inv.status)} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-900 border-t border-slate-800">
              <tr>
                <td colSpan={2} className="px-4 py-3 text-slate-400 text-sm">{invoices.length} invoice{invoices.length !== 1 ? 's' : ''}</td>
                <td className="px-4 py-3 text-right font-bold text-white tabular-nums">{formatCurrency(totalBilled, '₹')}</td>
                <td className="px-4 py-3 text-right font-bold text-emerald-400 tabular-nums">{formatCurrency(totalPaid, '₹')}</td>
                <td className="px-4 py-3 text-right font-bold text-amber-400 tabular-nums">{formatCurrency(outstanding, '₹')}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

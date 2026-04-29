import { useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts'
import { trpc }     from '@/trpc'
import { formatCurrency, todayISO, firstDayOfMonth } from '@tradebook/shared'
import Spinner from '@/components/ui/Spinner'
import { useLicense, hasFeature } from '@/hooks/useLicense'

// ── Palette ────────────────────────────────────────────────────────────────
const PIE_COLORS = ['#6366f1', '#22d3ee', '#f59e0b', '#34d399', '#f87171', '#a78bfa', '#fb923c', '#38bdf8']

function KpiCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-slate-900 border border-slate-800 border-l-4 border-l-indigo-500 rounded-xl p-5">
      <p className="text-xs font-medium text-slate-400 mb-1">{label}</p>
      <p className="text-2xl font-bold text-white tabular-nums">{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </div>
  )
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ color: string; name: string; value: number }>; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs shadow-xl">
      <p className="text-slate-400 mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }}>{p.name}: {formatCurrency(p.value, 'Rs.')}</p>
      ))}
    </div>
  )
}

export default function Analytics() {
  const { payload: licensePay } = useLicense()
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())

  const isUnlocked = hasFeature(licensePay, 'analytics')

  const { data: topCustomers, isLoading: loadingCust } = trpc.reports.customerRevenue.useQuery(
    { from: dateFrom, to: dateTo, limit: 10 },
    { enabled: isUnlocked },
  )
  const { data: margins, isLoading: loadingMargins } = trpc.reports.profitMargins.useQuery(
    { from: dateFrom, to: dateTo },
    { enabled: isUnlocked },
  )
  const { data: payMethods, isLoading: loadingPay } = trpc.reports.paymentMethodTrend.useQuery(
    { from: dateFrom, to: dateTo },
    { enabled: isUnlocked },
  )

  if (!isUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center h-80 gap-4">
        <div className="w-16 h-16 rounded-2xl bg-indigo-950/50 border border-indigo-700/30 flex items-center justify-center">
          <svg className="w-8 h-8 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
        </div>
        <div className="text-center">
          <h3 className="text-lg font-semibold text-white mb-1">Advanced Analytics</h3>
          <p className="text-sm text-slate-400">Unlock deep business insights with a premium license.</p>
          <p className="text-xs text-slate-500 mt-1">Go to Settings → License to activate.</p>
        </div>
      </div>
    )
  }

  const totalRevenue = topCustomers?.reduce((s, r) => s + r.totalRevenue, 0) ?? 0
  const topMethodLabel = (m: string) => ({ cash: 'Cash', card: 'Card', bank_transfer: 'Bank', cheque: 'Cheque', credit_note: 'Credit' }[m] ?? m)

  return (
    <div className="space-y-6">
      {/* Header + date controls */}
      <div className="flex flex-wrap items-end gap-3 justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Advanced Analytics</h2>
          <p className="text-sm text-slate-400 mt-0.5">Deep business insights for the selected period</p>
        </div>
        <div className="flex items-end gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">From</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input" />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">To</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input" />
          </div>
        </div>
      </div>

      {/* Top customers */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-slate-300">Top Customers by Revenue</h3>
        </div>
        {loadingCust ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-5">
            <div className="space-y-2">
              {(topCustomers ?? []).map((r, i) => {
                const pct = totalRevenue > 0 ? (r.totalRevenue / totalRevenue) * 100 : 0
                return (
                  <div key={r.customerId ?? i}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-white font-medium truncate max-w-[55%]">{r.customerName}</span>
                      <span className="text-slate-400 tabular-nums">{formatCurrency(r.totalRevenue, 'Rs.')} ({pct.toFixed(1)}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
              {(topCustomers ?? []).length === 0 && <p className="text-sm text-slate-500 py-4">No data for this period</p>}
            </div>
            <div>
              <KpiCard
                label="Top Customer"
                value={topCustomers?.[0]?.customerName ?? '—'}
                sub={topCustomers?.[0] ? `${formatCurrency(topCustomers[0].totalRevenue, 'Rs.')} — ${topCustomers[0].invoiceCount} invoices` : undefined}
              />
            </div>
          </div>
        )}
      </div>

      {/* Profit margins by category */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-slate-300">Profit Margins by Category</h3>
        </div>
        {loadingMargins ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <div className="p-5">
            {(margins ?? []).length === 0 ? (
              <p className="text-sm text-slate-500">No data for this period</p>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={(margins ?? []).map((r) => ({
                  name:    r.categoryName.length > 12 ? r.categoryName.slice(0, 12) + '…' : r.categoryName,
                  Revenue: r.revenue,
                  COGS:    r.cogs,
                  Profit:  r.grossProfit,
                }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v: number) => `${(v / 100).toFixed(0)}`} />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
                  <Bar dataKey="Revenue" fill="#6366f1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="COGS"    fill="#f87171" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Profit"  fill="#34d399" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
            {/* Margin table */}
            {(margins ?? []).length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-800">
                      <th className="text-left py-2 text-slate-400 font-medium">Category</th>
                      <th className="text-right py-2 text-slate-400 font-medium">Revenue</th>
                      <th className="text-right py-2 text-slate-400 font-medium">Gross Profit</th>
                      <th className="text-right py-2 text-slate-400 font-medium">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {(margins ?? []).map((r) => (
                      <tr key={r.categoryName}>
                        <td className="py-2 text-white">{r.categoryName}</td>
                        <td className="py-2 text-right tabular-nums text-slate-300">{formatCurrency(r.revenue, 'Rs.')}</td>
                        <td className={`py-2 text-right tabular-nums font-medium ${r.grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{formatCurrency(r.grossProfit, 'Rs.')}</td>
                        <td className={`py-2 text-right tabular-nums font-bold ${r.marginPct >= 20 ? 'text-emerald-400' : r.marginPct >= 0 ? 'text-amber-400' : 'text-red-400'}`}>{r.marginPct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Payment method breakdown */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-slate-300">Revenue by Payment Method</h3>
        </div>
        {loadingPay ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={(payMethods ?? []).map((r) => ({ name: topMethodLabel(r.method ?? 'cash'), value: r.total }))}
                  cx="50%" cy="50%" innerRadius={55} outerRadius={90}
                  paddingAngle={3} dataKey="value"
                >
                  {(payMethods ?? []).map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: number) => formatCurrency(v, 'Rs.')} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#94a3b8' }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2">
              {(payMethods ?? []).map((r, i) => (
                <div key={r.method} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span className="text-slate-300 capitalize">{topMethodLabel(r.method ?? 'cash')}</span>
                  </div>
                  <span className="text-white tabular-nums font-medium">{formatCurrency(r.total, 'Rs.')}</span>
                </div>
              ))}
              {(payMethods ?? []).length === 0 && <p className="text-sm text-slate-500">No data for this period</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

import { useState } from 'react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, ResponsiveContainer, Legend,
  PieChart, Pie, Cell,
} from 'recharts'
import { Download, FileDown, ArrowUpDown, Lock } from 'lucide-react'
import { trpc }     from '@/trpc'
import { formatCurrency, todayISO, firstDayOfMonth, fmtDate } from '@tradebook/shared'
import { useLicense, hasFeature } from '@/hooks/useLicense'
import { useUIStore } from '@/stores/ui.store'
import Spinner from '@/components/ui/Spinner'
import UpgradePrompt from '@/components/ui/UpgradePrompt'
import Badge, { statusVariant } from '@/components/ui/Badge'
import { downloadCsv } from '@/utils/csvExport'
import { generateReportPdf } from '@/utils/pdfExport'
import { PageHeader, TabBar } from '@/components/ui/Design'

type Tab = 'overview' | 'pl' | 'sales' | 'purchases' | 'aging' | 'inventory' | 'tax' | 'expenses' | 'cash' | 'balance' | 'gst-filing' | 'gst-returns'

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview',    label: 'Analytics'      },
  { id: 'pl',          label: 'P & L'          },
  { id: 'sales',       label: 'Sales'          },
  { id: 'purchases',   label: 'Purchases'      },
  { id: 'aging',       label: 'Aging'          },
  { id: 'inventory',   label: 'Inventory'      },
  { id: 'tax',         label: 'Tax'            },
  { id: 'gst-filing',  label: 'GST Filing'     },
  { id: 'gst-returns', label: 'GST Returns'    },
  { id: 'expenses',    label: 'Expenses'       },
  { id: 'cash',        label: 'Daily Cash'     },
  { id: 'balance',     label: 'Balance Sheet'  },
]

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
        <p key={p.name} style={{ color: p.color }}>{p.name}: {formatCurrency(p.value, '₹')}</p>
      ))}
    </div>
  )
}

function OverviewTab() {
  const { payload: licensePay } = useLicense()
  const isUnlocked = hasFeature(licensePay, 'analytics')
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())
  const { data: dash, isLoading: loadingDash }    = trpc.reports.dashboard.useQuery({ from: dateFrom, to: dateTo }, { enabled: isUnlocked })
  const { data: trend, isLoading: loadingTrend }  = trpc.reports.salesTrend.useQuery({ from: dateFrom, to: dateTo }, { enabled: isUnlocked })
  const { data: topProds, isLoading: loadingTop } = trpc.reports.topProducts.useQuery({ from: dateFrom, to: dateTo, limit: 8 }, { enabled: isUnlocked })

  if (!isUnlocked) return <UpgradePrompt featureName="Advanced Analytics" featureId="analytics" price="₹999" variant="card" />
  if (loadingDash) return <div className="flex justify-center py-12"><Spinner /></div>

  return (
    <div className="space-y-6">
      {/* Date range */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs text-slate-400 mb-1">From</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input" />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">To</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input" />
        </div>
        {dateFrom > dateTo && <p className="text-xs text-amber-400 pb-2">"From" is after "To" — no data will match.</p>}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Sales"     value={formatCurrency(dash?.totalRevenue ?? 0, '₹')} sub={`${dash?.invoiceCount ?? 0} invoices`} />
        <KpiCard label="Purchases" value={formatCurrency(dash?.totalPurchases ?? 0, '₹')} />
        <KpiCard label="Expenses"  value={formatCurrency(dash?.totalExpenses ?? 0, '₹')} />
        <KpiCard label="Net Profit (est.)" value={formatCurrency(dash?.netProfit ?? 0, '₹')} />
      </div>

      {/* Sales Trend */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-300 mb-4">Sales &amp; Purchases Trend</h3>
        {loadingTrend ? <div className="flex justify-center py-8"><Spinner /></div> : (
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={(trend ?? []).map((r) => ({ date: r.date, Revenue: r.revenue, Count: r.count }))}>
              <defs>
                <linearGradient id="cSales" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#6366f1" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0}   />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
              <YAxis tickFormatter={(v) => formatCurrency(v, '₹')} tick={{ fontSize: 10, fill: '#64748b' }} width={80} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11, color: '#94a3b8' }} />
              <Area type="monotone" dataKey="Revenue" stroke="#6366f1" fill="url(#cSales)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Top Products */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-slate-300 mb-4">Top Products by Revenue</h3>
        {loadingTop ? <div className="flex justify-center py-8"><Spinner /></div> : (
          <ResponsiveContainer width="100%" height={200}>
              <BarChart data={(topProds ?? []).map((p) => ({ name: p.productName, Revenue: p.totalRevenue }))} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
              <XAxis type="number" tickFormatter={(v) => formatCurrency(v, '₹')} tick={{ fontSize: 9, fill: '#64748b' }} />
              <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10, fill: '#94a3b8' }} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="Revenue" fill="#6366f1" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}

function SalesTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())
  // Date range is filtered server-side so totals stay correct beyond the 500-row page
  const { data, isLoading } = trpc.saleInvoices.list.useQuery({ page: 1, perPage: 500, search: '', sortBy: 'invoiceDate', sortDir: 'desc', from: dateFrom, to: dateTo })
  const { data: customers } = trpc.customers.list.useQuery({ page: 1, perPage: 500, search: '', sortBy: 'name', sortDir: 'asc' })
  const { data: bizSettings } = trpc.settings.get.useQuery()
  const rows = data?.rows ?? []

  const totalRevenue  = rows.reduce((s, r) => s + r.total,          0)
  const totalDiscount = rows.reduce((s, r) => s + r.discountAmount,  0)
  const totalPaid     = rows.reduce((s, r) => s + r.amountPaid,      0)
  const totalBalance  = rows.reduce((s, r) => s + (r.total - r.amountPaid), 0)

  const byStatus = ['paid', 'partial', 'confirmed', 'cancelled'].map((s) => ({
    name: s, value: rows.filter((r) => r.status === s).reduce((acc, r) => acc + r.total, 0),
  })).filter(x => x.value > 0)
  const STATUS_COLORS = ['#22c55e', '#f97316', '#6366f1', '#ef4444']

  const handleCsvExport = () => downloadCsv(rows.map((r) => ({
    invoiceNo: r.invoiceNo, date: r.invoiceDate,
    customer: customers?.rows.find((c) => c.id === r.customerId)?.name ?? 'Walk-in',
    total: r.total / 100, discount: r.discountAmount / 100, paid: r.amountPaid / 100,
    balance: (r.total - r.amountPaid) / 100, status: r.status,
  })), `sales-${dateFrom}-${dateTo}`)

  const handlePdfExport = () => generateReportPdf(
    'Sales Report',
    `${dateFrom} to ${dateTo}`,
    [
      { header: 'Invoice #',   key: 'invoiceNo',  width: 28 },
      { header: 'Date',        key: 'date',       width: 22 },
      { header: 'Customer',    key: 'customer',   width: 38 },
      { header: 'Total',       key: 'total',      align: 'right', width: 26 },
      { header: 'Discount',    key: 'discount',   align: 'right', width: 22 },
      { header: 'Paid',        key: 'paid',       align: 'right', width: 26 },
      { header: 'Balance',     key: 'balance',    align: 'right', width: 22 },
      { header: 'Status',      key: 'status',     align: 'center', width: 18 },
    ],
    rows.map((r) => ({
      invoiceNo: r.invoiceNo,
      date:      r.invoiceDate,
      customer:  customers?.rows.find((c) => c.id === r.customerId)?.name ?? 'Walk-in',
      total:     formatCurrency(r.total,                  bizSettings?.currencySymbol ?? '₹'),
      discount:  r.discountAmount > 0 ? formatCurrency(r.discountAmount, bizSettings?.currencySymbol ?? '₹') : '—',
      paid:      formatCurrency(r.amountPaid,             bizSettings?.currencySymbol ?? '₹'),
      balance:   formatCurrency(r.total - r.amountPaid,   bizSettings?.currencySymbol ?? '₹'),
      status:    r.status,
    })),
    [
      { label: 'Total Revenue:',    value: formatCurrency(totalRevenue,  bizSettings?.currencySymbol ?? '₹') },
      { label: 'Total Discounts:',  value: formatCurrency(totalDiscount, bizSettings?.currencySymbol ?? '₹') },
      { label: 'Total Collected:',  value: formatCurrency(totalPaid,     bizSettings?.currencySymbol ?? '₹') },
      { label: 'Outstanding Balance:', value: formatCurrency(totalBalance, bizSettings?.currencySymbol ?? '₹') },
    ],
    bizSettings?.businessName,
    (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-3 items-center flex-wrap">
        <DateFilter from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo} />
        <div className="ml-auto flex items-center gap-3 flex-wrap">
          <span className="text-sm text-slate-400">
            Revenue: <span className="text-white font-medium">{formatCurrency(totalRevenue, '₹')}</span>
            {totalBalance > 0 && <span className="ml-3 text-amber-400">Outstanding: {formatCurrency(totalBalance, '₹')}</span>}
          </span>
          <button onClick={hasFeature(licensePay,'data-export') ? handleCsvExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
          </button>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
          <p className="text-xs text-slate-400 mb-1">Invoices</p>
          <p className="text-2xl font-bold text-white">{rows.length}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
          <p className="text-xs text-slate-400 mb-1">Revenue</p>
          <p className="text-lg font-bold text-white tabular-nums">{formatCurrency(totalRevenue, '₹')}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
          <p className="text-xs text-slate-400 mb-1">Collected</p>
          <p className="text-lg font-bold text-emerald-400 tabular-nums">{formatCurrency(totalPaid, '₹')}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
          <p className="text-xs text-slate-400 mb-1">Outstanding</p>
          <p className={`text-lg font-bold tabular-nums ${totalBalance > 0 ? 'text-amber-400' : 'text-slate-400'}`}>{formatCurrency(totalBalance, '₹')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Status breakdown pie */}
        {byStatus.length > 0 && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-4">Revenue by Status</h3>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={byStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                  {byStatus.map((_, i) => <Cell key={i} fill={STATUS_COLORS[i % STATUS_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number) => formatCurrency(v, '₹')} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Invoice table */}
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-3 py-2.5 font-medium text-slate-400">Invoice</th>
                <th className="text-left px-3 py-2.5 font-medium text-slate-400">Customer</th>
                <th className="text-right px-3 py-2.5 font-medium text-slate-400">Total</th>
                <th className="text-right px-3 py-2.5 font-medium text-slate-400">Balance</th>
                <th className="text-center px-3 py-2.5 font-medium text-slate-400">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {isLoading && <tr><td colSpan={5} className="text-center py-8"><Spinner /></td></tr>}
              {!isLoading && rows.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-slate-500">No records in this period</td></tr>}
              {rows.map((r) => {
                const rCurrency = (r as Record<string, unknown>).currency as string | undefined
                const isForeign = rCurrency && rCurrency !== 'INR'
                return (
                <tr key={r.id} className="hover:bg-slate-900/50">
                  <td className="px-3 py-2 font-mono text-indigo-400">{r.invoiceNo}</td>
                  <td className="px-3 py-2 text-slate-300 truncate max-w-[120px]">{customers?.rows.find((c) => c.id === r.customerId)?.name ?? 'Walk-in'}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-white">
                    {formatCurrency(r.total, '₹')}
                    {isForeign && <span className="ml-1 text-[10px] text-sky-400 font-mono" title={`Original currency: ${rCurrency}`}>{rCurrency}</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <span className={r.total - r.amountPaid > 0 ? 'text-amber-400' : 'text-slate-500'}>{formatCurrency(r.total - r.amountPaid, '₹')}</span>
                  </td>
                  <td className="px-3 py-2 text-center"><Badge label={r.status} variant={statusVariant(r.status)} /></td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function PurchasesTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())
  // Date range is filtered server-side so totals stay correct beyond the 500-row page
  const { data, isLoading } = trpc.purchaseInvoices.list.useQuery({ page: 1, perPage: 500, search: '', sortBy: 'invoiceDate', sortDir: 'desc', from: dateFrom, to: dateTo })
  const { data: suppliers } = trpc.suppliers.list.useQuery({ page: 1, perPage: 500, search: '', sortBy: 'name', sortDir: 'asc' })
  const { data: bizSettings } = trpc.settings.get.useQuery()
  const rows = data?.rows ?? []

  const totalCost    = rows.reduce((s, r) => s + r.total,                      0)
  const totalPaid    = rows.reduce((s, r) => s + r.amountPaid,                  0)
  const totalBalance = rows.reduce((s, r) => s + (r.total - r.amountPaid),     0)

  const handleCsvExport = () => downloadCsv(rows.map((r) => ({
    invoiceNo: r.invoiceNo, date: r.invoiceDate,
    supplier: suppliers?.rows.find((s) => s.id === r.supplierId)?.name ?? '—',
    total: r.total / 100, paid: r.amountPaid / 100,
    balance: (r.total - r.amountPaid) / 100, status: r.status,
  })), `purchases-${dateFrom}-${dateTo}`)

  const handlePdfExport = () => generateReportPdf(
    'Purchases Report',
    `${dateFrom} to ${dateTo}`,
    [
      { header: 'Invoice #',  key: 'invoiceNo', width: 28 },
      { header: 'Date',       key: 'date',      width: 22 },
      { header: 'Supplier',   key: 'supplier',  width: 40 },
      { header: 'Total',      key: 'total',     align: 'right', width: 26 },
      { header: 'Paid',       key: 'paid',      align: 'right', width: 26 },
      { header: 'Balance',    key: 'balance',   align: 'right', width: 22 },
      { header: 'Status',     key: 'status',    align: 'center', width: 18 },
    ],
    rows.map((r) => ({
      invoiceNo: r.invoiceNo,
      date:      r.invoiceDate,
      supplier:  suppliers?.rows.find((s) => s.id === r.supplierId)?.name ?? '—',
      total:     formatCurrency(r.total,                  bizSettings?.currencySymbol ?? '₹'),
      paid:      formatCurrency(r.amountPaid,             bizSettings?.currencySymbol ?? '₹'),
      balance:   formatCurrency(r.total - r.amountPaid,   bizSettings?.currencySymbol ?? '₹'),
      status:    r.status,
    })),
    [
      { label: 'Total Purchases:', value: formatCurrency(totalCost,    bizSettings?.currencySymbol ?? '₹') },
      { label: 'Total Paid:',      value: formatCurrency(totalPaid,    bizSettings?.currencySymbol ?? '₹') },
      { label: 'Outstanding:',     value: formatCurrency(totalBalance, bizSettings?.currencySymbol ?? '₹') },
    ],
    bizSettings?.businessName,
    (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-3 items-center flex-wrap">
        <DateFilter from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo} />
        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-slate-400">
            Total: <span className="text-white font-medium">{formatCurrency(totalCost, '₹')}</span>
            {totalBalance > 0 && <span className="ml-3 text-amber-400">Payable: {formatCurrency(totalBalance, '₹')}</span>}
          </span>
          <button onClick={hasFeature(licensePay,'data-export') ? handleCsvExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-900 border-b border-slate-800">
            <tr>
              <th className="text-left px-4 py-2.5 font-medium text-slate-400">Invoice #</th>
              <th className="text-left px-4 py-2.5 font-medium text-slate-400">Date</th>
              <th className="text-left px-4 py-2.5 font-medium text-slate-400">Supplier</th>
              <th className="text-right px-4 py-2.5 font-medium text-slate-400">Total</th>
              <th className="text-right px-4 py-2.5 font-medium text-slate-400">Paid</th>
              <th className="text-right px-4 py-2.5 font-medium text-slate-400">Balance</th>
              <th className="text-center px-4 py-2.5 font-medium text-slate-400">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={7} className="text-center py-8"><Spinner /></td></tr>}
            {!isLoading && rows.length === 0 && <tr><td colSpan={7} className="text-center py-8 text-slate-500">No records in this period</td></tr>}
            {rows.map((r) => {
              const rCurrency = (r as Record<string, unknown>).currency as string | undefined
              const isForeign = rCurrency && rCurrency !== 'INR'
              return (
              <tr key={r.id} className="hover:bg-slate-900/50">
                <td className="px-4 py-2.5 font-mono text-indigo-400">{r.invoiceNo}</td>
                <td className="px-4 py-2.5 text-slate-300">{r.invoiceDate}</td>
                <td className="px-4 py-2.5 text-slate-300">{suppliers?.rows.find((s) => s.id === r.supplierId)?.name ?? '—'}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-white font-medium">
                  {formatCurrency(r.total, '₹')}
                  {isForeign && <span className="ml-1 text-[10px] text-sky-400 font-mono" title={`Original currency: ${rCurrency}`}>{rCurrency}</span>}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-400">{formatCurrency(r.amountPaid, '₹')}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  <span className={r.total - r.amountPaid > 0 ? 'text-amber-400' : 'text-slate-500'}>{formatCurrency(r.total - r.amountPaid, '₹')}</span>
                </td>
                <td className="px-4 py-2.5 text-center"><Badge label={r.status} variant={statusVariant(r.status)} /></td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ExpensesTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())
  const { data: cats = [] } = trpc.expenses.categories.list.useQuery()
  const { data, isLoading } = trpc.expenses.list.useQuery({ page: 1, perPage: 500, from: dateFrom, to: dateTo })
  const { data: bizSettings } = trpc.settings.get.useQuery()
  const rows = data?.rows ?? []

  const byCategory = cats.map((c) => ({ name: c.name, amount: rows.filter((r) => r.categoryId === c.id).reduce((s, r) => s + r.amount, 0) })).filter((x) => x.amount > 0)
  const total = rows.reduce((s, r) => s + r.amount, 0)
  const sym   = bizSettings?.currencySymbol ?? '₹'
  const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f97316', '#eab308', '#22c55e', '#06b6d4']

  const handleExport = () => downloadCsv(rows.map((r) => ({ date: r.paidAt, description: r.description, category: cats.find((c) => c.id === r.categoryId)?.name ?? '', amount: r.amount / 100, method: r.method })), `expenses-${dateFrom}-${dateTo}`)

  const handlePdfExport = () => generateReportPdf(
    'Expenses Report',
    `${dateFrom} to ${dateTo}`,
    [
      { header: 'Date',        key: 'date',        width: 22 },
      { header: 'Description', key: 'description', width: 60 },
      { header: 'Category',    key: 'category',    width: 35 },
      { header: 'Method',      key: 'method',      width: 25 },
      { header: 'Amount',      key: 'amount',      align: 'right', width: 28 },
    ],
    rows.map((r) => ({
      date:        r.paidAt,
      description: r.description,
      category:    cats.find((c) => c.id === r.categoryId)?.name ?? '—',
      method:      r.method.replace('_', ' '),
      amount:      formatCurrency(r.amount, sym),
    })),
    [{ label: 'Total Expenses:', value: formatCurrency(total, sym) }],
    bizSettings?.businessName,
    (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
  )

  return (
    <div className="space-y-5">
      <div className="flex gap-3 items-center flex-wrap">
        <DateFilter from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo} />
        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-slate-400">Total: <span className="text-white font-medium">{formatCurrency(total, '₹')}</span></span>
          <button onClick={hasFeature(licensePay,'data-export') ? handleExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
          </button>
        </div>
      </div>
      {!isLoading && byCategory.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-4">By Category (Bar)</h3>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={byCategory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} />
                <YAxis tickFormatter={(v) => formatCurrency(v, '₹')} tick={{ fontSize: 10, fill: '#64748b' }} width={80} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="amount" name="Amount" fill="#ec4899" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-300 mb-4">By Category (Pie)</h3>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={byCategory} dataKey="amount" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                  {byCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number) => formatCurrency(v, '₹')} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-900 border-b border-slate-800">
            <tr>
              <th className="text-left px-4 py-2.5 font-medium text-slate-400">Date</th>
              <th className="text-left px-4 py-2.5 font-medium text-slate-400">Description</th>
              <th className="text-left px-4 py-2.5 font-medium text-slate-400">Category</th>
              <th className="text-left px-4 py-2.5 font-medium text-slate-400">Method</th>
              <th className="text-right px-4 py-2.5 font-medium text-slate-400">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={5} className="text-center py-8"><Spinner /></td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-900/50">
                <td className="px-4 py-2.5 text-slate-300">{r.paidAt}</td>
                <td className="px-4 py-2.5 text-white">{r.description}</td>
                <td className="px-4 py-2.5 text-slate-400">{cats.find((c) => c.id === r.categoryId)?.name ?? '—'}</td>
                <td className="px-4 py-2.5 text-slate-400 capitalize">{r.method.replace(/_/g, ' ')}</td>
                <td className="px-4 py-2.5 text-right font-medium text-white tabular-nums">{formatCurrency(r.amount, '₹')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function PLTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())
  const { data, isLoading } = trpc.reports.profitAndLoss.useQuery({ from: dateFrom, to: dateTo })
  const { data: bizSettings } = trpc.settings.get.useQuery()

  const rows: { label: string; value: number; bold?: boolean; separator?: boolean; color?: string }[] = data ? [
    { label: 'Gross Revenue',      value: data.revenue,        bold: true },
    { label: 'Discounts Given',    value: -data.discounts,     color: 'text-red-400' },
    { label: 'Cost of Goods Sold', value: -data.cogs,          color: 'text-red-400' },
    { label: 'Gross Profit',       value: data.grossProfit,    bold: true, separator: true, color: data.grossProfit >= 0 ? 'text-emerald-400' : 'text-red-400' },
    { label: 'Total Expenses',     value: -data.totalExpenses, color: 'text-red-400' },
    { label: 'Net Profit',         value: data.netProfit,      bold: true, separator: true, color: data.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400' },
  ] : []

  const sym = bizSettings?.currencySymbol ?? '₹'

  const handlePdfExport = () => {
    if (!data) return
    generateReportPdf(
      'Profit & Loss Statement',
      `${dateFrom} to ${dateTo}`,
      [
        { header: 'Item',    key: 'label', width: 80 },
        { header: 'Amount',  key: 'value', align: 'right', width: 40 },
      ],
      [
        { label: 'Gross Revenue',       value: formatCurrency(data.revenue,        sym) },
        { label: 'Discounts Given',     value: `(${formatCurrency(data.discounts,  sym)})` },
        { label: 'Cost of Goods Sold',  value: `(${formatCurrency(data.cogs,       sym)})` },
        { label: 'Gross Profit',        value: formatCurrency(data.grossProfit,     sym) },
        { label: 'Total Expenses',      value: `(${formatCurrency(data.totalExpenses, sym)})` },
        { label: 'Net Profit',          value: formatCurrency(data.netProfit,       sym) },
        { label: 'Tax Collected',       value: formatCurrency(data.taxCollected,    sym) },
      ],
      [
        { label: 'Gross Margin %:', value: data.revenue > 0 ? `${((data.grossProfit / data.revenue) * 100).toFixed(1)}%` : '—' },
        { label: 'Net Margin %:',   value: data.revenue > 0 ? `${((data.netProfit   / data.revenue) * 100).toFixed(1)}%` : '—' },
      ],
      bizSettings?.businessName,
      (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-3 items-center flex-wrap">
        <DateFilter from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo} />
        {data && <span className="text-xs text-slate-500 ml-auto">{data.invoiceCount} invoices</span>}
        {data && (
          <>
            <button onClick={hasFeature(licensePay,'data-export') ? () => downloadCsv([{ revenue: data.revenue / 100, cogs: data.cogs / 100, grossProfit: data.grossProfit / 100, totalExpenses: data.totalExpenses / 100, netProfit: data.netProfit / 100 }], `pl-${dateFrom}-${dateTo}`) : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
              {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
            </button>
            <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
              {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
            </button>
          </>
        )}
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Spinner size={32} /></div> : data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* P&L Summary */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-300">Income Statement</h3>
            </div>
            <div className="divide-y divide-slate-800/60">
              {rows.map((r) => (
                <div key={r.label} className={`flex items-center justify-between px-5 py-3 ${r.separator ? 'bg-slate-800/40' : ''}`}>
                  <span className={`text-sm ${r.bold ? 'font-semibold text-white' : 'text-slate-400'}`}>{r.label}</span>
                  <span className={`text-sm font-medium tabular-nums ${r.color ?? 'text-white'}`}>{formatCurrency(Math.abs(r.value), '₹')}{r.value < 0 ? ' (dr)' : ''}</span>
                </div>
              ))}
              <div className="flex items-center justify-between px-5 py-3">
                <span className="text-xs text-slate-500">Tax Collected</span>
                <span className="text-xs text-slate-500 tabular-nums">{formatCurrency(data.taxCollected, '₹')}</span>
              </div>
              {data.revenue > 0 && (
                <div className="flex items-center justify-between px-5 py-3 bg-slate-800/20">
                  <span className="text-xs text-slate-500">Gross Margin</span>
                  <span className="text-xs text-slate-400 tabular-nums font-medium">
                    {((data.grossProfit / data.revenue) * 100).toFixed(1)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Monthly chart */}
          {data.monthlyBreakdown.length > 1 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-300 mb-4">Monthly Revenue</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={data.monthlyBreakdown.map((r) => ({ month: r.month, Revenue: r.revenue }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis tickFormatter={(v) => formatCurrency(v, '₹')} tick={{ fontSize: 10, fill: '#64748b' }} width={80} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="Revenue" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Aging Tab ───────────────────────────────────────────────────────────────
const BUCKETS = ['current', '1-30', '31-60', '61-90', '90+'] as const
type Bucket = typeof BUCKETS[number]

function AgingTab() {
  const [view, setView] = useState<'customers' | 'suppliers'>('customers')
  const { data: custData = [], isLoading: loadingCust } = trpc.reports.customerAging.useQuery()
  const { data: suppData = [], isLoading: loadingSupp } = trpc.reports.supplierAging.useQuery()
  const [agingSortCol, setAgingSortCol] = useState<'balance' | 'total' | 'daysOverdue'>('daysOverdue')
  const [agingSortDir, setAgingSortDir] = useState<'asc' | 'desc'>('desc')

  const toggleAgingSort = (col: typeof agingSortCol) => {
    if (agingSortCol === col) setAgingSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setAgingSortCol(col); setAgingSortDir('desc') }
  }
  const agingSortInd = (col: typeof agingSortCol) => agingSortCol === col ? (agingSortDir === 'asc' ? ' ▲' : ' ▼') : ''

  const rawRows = view === 'customers' ? custData : suppData
  const rows = [...rawRows].sort((a, b) => {
    const av = a[agingSortCol] as number, bv = b[agingSortCol] as number
    return agingSortDir === 'asc' ? av - bv : bv - av
  })
  const loading = view === 'customers' ? loadingCust : loadingSupp

  // Summarize by bucket
  const summary = BUCKETS.map((b) => {
    const bucket = rows.filter((r) => r.bucket === b)
    return { bucket: b, count: bucket.length, total: bucket.reduce((s, r) => s + r.balance, 0) }
  })

  const bucketColor: Record<Bucket, string> = {
    'current': 'text-slate-300', '1-30': 'text-yellow-400',
    '31-60': 'text-orange-400',  '61-90': 'text-red-400', '90+': 'text-red-600',
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        {(['customers', 'suppliers'] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors ${view === v ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
            {v === 'customers' ? 'Receivables (Customers)' : 'Payables (Suppliers)'}
          </button>
        ))}
      </div>

      {/* Bucket summary */}
      <div className="grid grid-cols-5 gap-3">
        {summary.map((s) => (
          <div key={s.bucket} className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
            <p className="text-xs text-slate-500 mb-1">{s.bucket === 'current' ? 'Current' : `${s.bucket} days`}</p>
            <p className={`text-lg font-bold tabular-nums ${bucketColor[s.bucket as Bucket]}`}>{formatCurrency(s.total, '₹')}</p>
            <p className="text-xs text-slate-500 mt-1">{s.count} invoice{s.count !== 1 ? 's' : ''}</p>
          </div>
        ))}
      </div>

      {/* Detailed table */}
      {loading ? <div className="flex justify-center py-8"><Spinner size={32} /></div> : (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">{view === 'customers' ? 'Customer' : 'Supplier'}</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Invoice #</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Date</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleAgingSort('total')}>Total{agingSortInd('total')}</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleAgingSort('balance')}>Balance{agingSortInd('balance')}</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleAgingSort('daysOverdue')}>Overdue{agingSortInd('daysOverdue')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.length === 0 && <tr><td colSpan={6} className="text-center py-8 text-slate-500">No outstanding invoices</td></tr>}
              {rows.map((r) => (
                <tr key={r.invoiceId} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2.5 text-slate-200">{view === 'customers' ? (r as typeof custData[0]).customerName ?? '—' : (r as typeof suppData[0]).supplierName ?? '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-indigo-400">{r.invoiceNo}</td>
                  <td className="px-4 py-2.5 text-slate-400">{fmtDate(r.invoiceDate)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-white">{formatCurrency(r.total, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-amber-400 font-medium">{formatCurrency(r.balance, '₹')}</td>
                  <td className="px-4 py-2.5 text-center">
                    {r.daysOverdue === 0 ? <span className="text-slate-400">Current</span> : <span className={`font-medium ${bucketColor[r.bucket as Bucket]}`}>{r.daysOverdue}d</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── Inventory Tab ────────────────────────────────────────────────────────────
function InventoryTab() {
  const { payload: licensePay } = useLicense()
  const isUnlocked = hasFeature(licensePay, 'gst-filing')
  const addToast = useUIStore((s) => s.addToast)
  const { data = [], isLoading } = trpc.reports.inventoryValuation.useQuery(undefined, { enabled: isUnlocked })
  const { data: bizSettings } = trpc.settings.get.useQuery()
  const [filter, setFilter] = useState<'all' | 'lowstock'>('all')
  const [sortCol, setSortCol] = useState<'productName' | 'quantity' | 'costPrice' | 'stockValue' | 'retailValue'>('productName')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  const toggleSort = (col: typeof sortCol) => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('asc') }
  }
  const sortIndicator = (col: typeof sortCol) => sortCol === col ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''

  const filtered = filter === 'lowstock' ? data.filter((r) => r.isLowStock) : data
  const rows = [...filtered].sort((a, b) => {
    const av = a[sortCol], bv = b[sortCol]
    const cmp = typeof av === 'string' ? av.localeCompare(bv as string) : (av as number) - (bv as number)
    return sortDir === 'asc' ? cmp : -cmp
  })
  const totalCost   = rows.reduce((s, r) => s + r.stockValue, 0)
  const totalRetail = rows.reduce((s, r) => s + r.retailValue, 0)
  const sym = bizSettings?.currencySymbol ?? '₹'

  const handlePdfExport = () => generateReportPdf(
    'Inventory Valuation',
    `As of ${todayISO()}`,
    [
      { header: 'Product',       key: 'productName', width: 48 },
      { header: 'SKU',           key: 'sku',         width: 24 },
      { header: 'Category',      key: 'categoryName',width: 28 },
      { header: 'Qty',           key: 'quantity',    align: 'right', width: 18 },
      { header: 'Cost/Unit',     key: 'costPrice',   align: 'right', width: 26 },
      { header: 'Stock Value',   key: 'stockValue',  align: 'right', width: 26 },
      { header: 'Retail Value',  key: 'retailValue', align: 'right', width: 26 },
      { header: 'Status',        key: 'status',      align: 'center', width: 18 },
    ],
    rows.map((r) => ({
      productName:  r.productName,
      sku:          r.sku,
      categoryName: r.categoryName ?? '—',
      quantity:     `${r.quantity} ${r.unit}`,
      costPrice:    formatCurrency(r.costPrice,  sym),
      stockValue:   formatCurrency(r.stockValue, sym),
      retailValue:  formatCurrency(r.retailValue, sym),
      status:       r.isLowStock ? 'Low Stock' : 'OK',
    })),
    [
      { label: 'Total Cost Value:',   value: formatCurrency(totalCost,   sym) },
      { label: 'Total Retail Value:', value: formatCurrency(totalRetail, sym) },
      { label: 'Products Count:',     value: `${rows.length}` },
    ],
    bizSettings?.businessName,
    (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
  )

  // Group by category for summary
  const catMap = new Map<string, { cost: number; retail: number; items: number }>()
  for (const r of rows) {
    const k = r.categoryName ?? 'Uncategorised'
    const curr = catMap.get(k) ?? { cost: 0, retail: 0, items: 0 }
    catMap.set(k, { cost: curr.cost + r.stockValue, retail: curr.retail + r.retailValue, items: curr.items + 1 })
  }

  if (!isUnlocked) return <UpgradePrompt featureName="Inventory Valuation" featureId="gst-filing" price="₹999" variant="card" />

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-lg p-0.5">
          {(['all', 'lowstock'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 text-xs rounded font-medium transition-colors ${filter === f ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>
              {f === 'all' ? 'All Products' : 'Low Stock'}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-4">
          <span className="text-sm text-slate-400">Cost Value: <span className="text-white font-bold tabular-nums">{formatCurrency(totalCost, '₹')}</span></span>
          <span className="text-sm text-slate-400">Retail Value: <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(totalRetail, '₹')}</span></span>
          <button onClick={hasFeature(licensePay,'data-export') ? () => downloadCsv(data.map((r) => ({ sku: r.sku, name: r.productName, qty: r.quantity, unit: r.unit, costPrice: r.costPrice / 100, stockValue: r.stockValue / 100, retailValue: r.retailValue / 100, lowStock: r.isLowStock })), 'inventory-valuation') : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={data.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
          </button>
        </div>
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Spinner size={32} /></div> : (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleSort('productName')}>Product{sortIndicator('productName')}</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Category</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleSort('quantity')}>Qty{sortIndicator('quantity')}</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleSort('costPrice')}>Cost/Unit{sortIndicator('costPrice')}</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleSort('stockValue')}>Stock Value{sortIndicator('stockValue')}</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400 cursor-pointer select-none hover:text-slate-200" onClick={() => toggleSort('retailValue')}>Retail Value{sortIndicator('retailValue')}</th>
                <th className="text-center px-4 py-2.5 font-medium text-slate-400">Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.length === 0 && <tr><td colSpan={7} className="text-center py-8 text-slate-500">No products found</td></tr>}
              {rows.map((r) => (
                <tr key={r.productId} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2.5">
                    <p className="text-white font-medium">{r.productName}</p>
                    <p className="text-slate-500 font-mono">{r.sku}</p>
                  </td>
                  <td className="px-4 py-2.5 text-slate-400">{r.categoryName ?? '—'}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{r.quantity} {r.unit}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(r.costPrice, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium text-white">{formatCurrency(r.stockValue, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-emerald-400">{formatCurrency(r.retailValue, '₹')}</td>
                  <td className="px-4 py-2.5 text-center">
                    {r.isLowStock
                      ? <Badge label="Low" variant="red" />
                      : <Badge label="OK" variant="green" />}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-900 border-t border-slate-800">
              <tr>
                <td colSpan={4} className="px-4 py-2.5 text-slate-400">{rows.length} product{rows.length !== 1 ? 's' : ''}</td>
                <td className="px-4 py-2.5 text-right font-bold text-white tabular-nums">{formatCurrency(totalCost, '₹')}</td>
                <td className="px-4 py-2.5 text-right font-bold text-emerald-400 tabular-nums">{formatCurrency(totalRetail, '₹')}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── Tax Tab ──────────────────────────────────────────────────────────────────
function TaxTab() {
  const { payload: licensePay } = useLicense()
  const isUnlocked = hasFeature(licensePay, 'gst-filing')
  const addToast = useUIStore((s) => s.addToast)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())
  const { data, isLoading } = trpc.reports.taxCollected.useQuery({ from: dateFrom, to: dateTo }, { enabled: isUnlocked })
  const { data: bizSettings } = trpc.settings.get.useQuery()
  const sym = bizSettings?.currencySymbol ?? '₹'

  const handlePdfExport = () => {
    if (!data) return
    generateReportPdf(
      'Tax Report',
      `${dateFrom} to ${dateTo}`,
      [
        { header: 'Product',       key: 'productName', width: 50 },
        { header: 'SKU',           key: 'sku',         width: 24 },
        { header: 'Tax Rate',      key: 'taxRate',     align: 'right', width: 20 },
        { header: 'Qty Sold',      key: 'qty',         align: 'right', width: 18 },
        { header: 'Taxable Sales', key: 'lineTotal',   align: 'right', width: 28 },
        { header: 'CGST',          key: 'cgst',        align: 'right', width: 22 },
        { header: 'SGST',          key: 'sgst',        align: 'right', width: 22 },
        { header: 'IGST',          key: 'igst',        align: 'right', width: 22 },
        { header: 'Tax Amount',    key: 'taxAmount',   align: 'right', width: 24 },
      ],
      data.rows.map((r) => ({
        productName: r.productName,
        sku:         r.sku,
        taxRate:     `${(r.taxRate / 100).toFixed(1)}%`,
        qty:         `${r.qty}`,
        lineTotal:   formatCurrency(r.lineTotal,  sym),
        cgst:        formatCurrency(r.cgst,       sym),
        sgst:        formatCurrency(r.sgst,       sym),
        igst:        formatCurrency(r.igst,       sym),
        taxAmount:   formatCurrency(r.taxAmount,  sym),
      })),
      [
        { label: 'Total Taxable Sales:', value: formatCurrency(data.totalTaxable ?? data.totalSales - data.totalTax, sym) },
        { label: 'CGST:',                value: formatCurrency(data.totalCgst, sym) },
        { label: 'SGST:',                value: formatCurrency(data.totalSgst, sym) },
        { label: 'IGST:',                value: formatCurrency(data.totalIgst, sym) },
        { label: 'Total Tax Collected:', value: formatCurrency(data.totalTax,  sym) },
      ],
      bizSettings?.businessName,
      (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
    )
  }

  if (!isUnlocked) return <UpgradePrompt featureName="Tax Report" featureId="gst-filing" price="₹999" variant="card" />

  return (
    <div className="space-y-5">
      <div className="flex gap-3 items-center">
        <DateFilter from={dateFrom} to={dateTo} onFrom={setDateFrom} onTo={setDateTo} />
        {data && (
          <div className="ml-auto flex items-center gap-4">
            <span className="text-sm text-slate-400">Taxable Sales: <span className="text-white font-bold tabular-nums">{formatCurrency(data.totalSales, '₹')}</span></span>
            <span className="text-sm text-slate-400">Tax Collected: <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(data.totalTax, '₹')}</span></span>
            <button onClick={hasFeature(licensePay,'data-export') ? () => downloadCsv(data.rows.map((r) => ({ product: r.productName, sku: r.sku, taxRate: (r.taxRate / 100).toFixed(1) + '%', qty: r.qty, taxable: r.taxableValue / 100, cgst: r.cgst / 100, sgst: r.sgst / 100, igst: r.igst / 100, tax: r.taxAmount / 100 })), `tax-${dateFrom}-${dateTo}`) : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
              {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
            </button>
            <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={data.rows.length === 0} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
              {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
            </button>
          </div>
        )}
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Spinner size={32} /></div> : (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Product</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">SKU</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Tax Rate</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Qty Sold</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Taxable Sales</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">CGST</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">SGST</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">IGST</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Tax Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {(data?.rows ?? []).length === 0 && <tr><td colSpan={9} className="text-center py-8 text-slate-500">No taxable items in this period</td></tr>}
              {(data?.rows ?? []).map((r, i) => (
                <tr key={i} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2.5 text-white">{r.productName}</td>
                  <td className="px-4 py-2.5 text-slate-400 font-mono">{r.sku}</td>
                  <td className="px-4 py-2.5 text-right text-slate-300 tabular-nums">{(r.taxRate / 100).toFixed(1)}%</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{r.qty}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(r.taxableValue, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(r.cgst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(r.sgst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(r.igst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium text-emerald-400">{formatCurrency(r.taxAmount, '₹')}</td>
                </tr>
              ))}
            </tbody>
            {data && data.rows.length > 0 && (
              <tfoot className="bg-slate-900 border-t border-slate-800">
                <tr>
                  <td colSpan={4} className="px-4 py-2.5 text-slate-400">{data.rows.length} product{data.rows.length !== 1 ? 's' : ''}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-white tabular-nums">{formatCurrency(data.totalTaxable, '₹')}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-slate-300 tabular-nums">{formatCurrency(data.totalCgst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-slate-300 tabular-nums">{formatCurrency(data.totalSgst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-slate-300 tabular-nums">{formatCurrency(data.totalIgst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-emerald-400 tabular-nums">{formatCurrency(data.totalTax, '₹')}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  )
}

// ─── Daily Cash Tab ──────────────────────────────────────────────────────────
function DailyCashTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const [date, setDate] = useState(todayISO())
  const { data, isLoading } = trpc.reports.dailyCash.useQuery({ date })
  const { data: bizSettings } = trpc.settings.get.useQuery()
  const sym = bizSettings?.currencySymbol ?? '₹'

  const handleExport = () => {
    if (!data) return
    const rows = [
      { type: 'SUMMARY', label: 'Sales Count',      value: data.salesCount },
      { type: 'SUMMARY', label: 'Sales Total',      value: data.salesTotal / 100 },
      { type: 'SUMMARY', label: 'Cash Received',    value: data.cashReceived / 100 },
      { type: 'SUMMARY', label: 'Change Given',     value: data.changeGiven / 100 },
      { type: 'SUMMARY', label: 'Expense Total',    value: data.expenseTotal / 100 },
      { type: 'SUMMARY', label: 'Net Cash',         value: data.netCash / 100 },
      ...data.transactions.map((t) => ({ type: 'SALE',    label: t.invoiceNo, value: t.total / 100 })),
      ...data.expenseDetails.map((e) => ({ type: 'EXPENSE', label: e.description, value: -(e.amount / 100) })),
    ]
    downloadCsv(rows, `daily-cash-${date}`)
  }

  const handlePdfExport = () => {
    if (!data) return
    const txRows = data.transactions.map((t) => ({
      type:     'Sale',
      ref:      t.invoiceNo,
      customer: t.customerName ?? '—',
      method:   t.method,
      in:       formatCurrency(t.cashReceived, sym),
      out:      '—',
    }))
    const expRows = data.expenseDetails.map((e) => ({
      type:     'Expense',
      ref:      '—',
      customer: e.description,
      method:   e.method,
      in:       '—',
      out:      formatCurrency(e.amount, sym),
    }))
    generateReportPdf(
      'Daily Cash Report',
      `Date: ${date}`,
      [
        { header: 'Type',     key: 'type',     width: 20 },
        { header: 'Ref',      key: 'ref',      width: 26 },
        { header: 'Details',  key: 'customer', width: 46 },
        { header: 'Method',   key: 'method',   width: 22 },
        { header: 'Cash In',  key: 'in',       align: 'right', width: 26 },
        { header: 'Cash Out', key: 'out',      align: 'right', width: 26 },
      ],
      [...txRows, ...expRows],
      [
        { label: 'Sales Total:',   value: formatCurrency(data.salesTotal,   sym) },
        { label: 'Cash Received:', value: formatCurrency(data.cashReceived, sym) },
        { label: 'Change Given:',  value: formatCurrency(data.changeGiven,  sym) },
        { label: 'Expenses:',      value: formatCurrency(data.expenseTotal, sym) },
        { label: 'Net Cash:',      value: formatCurrency(data.netCash,      sym) },
      ],
      bizSettings?.businessName,
      (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-3 items-center">
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">Date</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input text-xs" />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={hasFeature(licensePay,'data-export') ? handleExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={!data} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={!data} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
          </button>
        </div>
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Spinner size={32} /></div> : data && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <p className="text-xs text-slate-400 mb-1">Sales</p>
            <p className="text-2xl font-bold text-white">{formatCurrency(data.salesTotal, '₹')}</p>
            <p className="text-xs text-slate-500 mt-1">{data.salesCount} invoices</p>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <p className="text-xs text-slate-400 mb-1">Cash Received</p>
            <p className="text-2xl font-bold text-emerald-400">{formatCurrency(data.cashReceived, '₹')}</p>
            <p className="text-xs text-slate-500 mt-1">Change: {formatCurrency(data.changeGiven, '₹')}</p>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <p className="text-xs text-slate-400 mb-1">Expenses</p>
            <p className="text-2xl font-bold text-red-400">{formatCurrency(data.expenseTotal, '₹')}</p>
            <p className="text-xs text-slate-500 mt-1">{data.expenseCount} items</p>
          </div>
          <div className="bg-indigo-900/40 border border-indigo-800 rounded-xl p-5 md:col-span-3">
            <p className="text-xs text-slate-400 mb-1">Net Cash (In Hand)</p>
            <p className={`text-3xl font-bold tabular-nums ${data.netCash >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{formatCurrency(data.netCash, '₹')}</p>
          </div>
        </div>
      )}

      {!isLoading && data && data.transactions.length > 0 && (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 bg-slate-900 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-300">Sales Transactions</h3>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Invoice</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Customer</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Method</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Total</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Cash</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {data.transactions.map((t, i) => (
                <tr key={i} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2.5 font-mono text-indigo-400">{t.invoiceNo}</td>
                  <td className="px-4 py-2.5 text-slate-300">{t.customerName ?? '—'}</td>
                  <td className="px-4 py-2.5 text-slate-400 capitalize">{t.method}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-white">{formatCurrency(t.total, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-emerald-400">{formatCurrency(t.cashReceived, '₹')}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-400">{t.changeGiven > 0 ? formatCurrency(t.changeGiven, '₹') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!isLoading && data && data.expenseDetails.length > 0 && (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 bg-slate-900 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-300">Expenses</h3>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Description</th>
                <th className="text-left px-4 py-2.5 font-medium text-slate-400">Method</th>
                <th className="text-right px-4 py-2.5 font-medium text-slate-400">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {data.expenseDetails.map((e, i) => (
                <tr key={i} className="hover:bg-slate-900/50">
                  <td className="px-4 py-2.5 text-white">{e.description}</td>
                  <td className="px-4 py-2.5 text-slate-400 capitalize">{e.method}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-red-400">{formatCurrency(e.amount, '₹')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ─── Balance Sheet Tab ────────────────────────────────────────────────────────
function BalanceSheetTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const { data, isLoading } = trpc.reports.balanceSheet.useQuery()
  const { data: bizSettings } = trpc.settings.get.useQuery()
  const sym = bizSettings?.currencySymbol ?? '₹'

  const handleExport = () => {
    if (!data) return
    downloadCsv([
      { section: 'Assets',      item: 'Inventory Value',           amount: data.assets.inventoryValue / 100 },
      { section: 'Assets',      item: 'Receivables (Customers)',   amount: data.assets.receivables / 100 },
      { section: 'Assets',      item: 'Customer Opening Balances', amount: data.assets.openingBalances / 100 },
      { section: 'Assets',      item: 'Total Assets',              amount: data.assets.total / 100 },
      { section: 'Liabilities', item: 'Payables (Suppliers)',      amount: data.liabilities.payables / 100 },
      { section: 'Liabilities', item: 'Supplier Opening Balances', amount: data.liabilities.openingBalances / 100 },
      { section: 'Liabilities', item: 'Total Liabilities',         amount: data.liabilities.total / 100 },
      { section: 'Equity',      item: 'Net Equity',                amount: data.equity / 100 },
    ], 'balance-sheet')
  }

  const handlePdfExport = () => {
    if (!data) return
    generateReportPdf(
      'Balance Sheet',
      `As of ${todayISO()}`,
      [
        { header: 'Section', key: 'section', width: 35 },
        { header: 'Item',    key: 'item',    width: 70 },
        { header: 'Amount',  key: 'amount',  align: 'right', width: 35 },
      ],
      [
        { section: 'Assets',      item: 'Inventory Value',           amount: formatCurrency(data.assets.inventoryValue,    sym) },
        { section: 'Assets',      item: 'Customer Receivables',      amount: formatCurrency(data.assets.receivables,       sym) },
        { section: 'Assets',      item: 'Opening Balances (Owed)',   amount: formatCurrency(data.assets.openingBalances,   sym) },
        { section: 'Assets',      item: 'Total Assets',              amount: formatCurrency(data.assets.total,             sym) },
        { section: 'Liabilities', item: 'Supplier Payables',         amount: formatCurrency(data.liabilities.payables,     sym) },
        { section: 'Liabilities', item: 'Opening Balances (Owed)',   amount: formatCurrency(data.liabilities.openingBalances, sym) },
        { section: 'Liabilities', item: 'Total Liabilities',         amount: formatCurrency(data.liabilities.total,        sym) },
        { section: 'Equity',      item: 'Net Equity (Assets − Liabilities)', amount: formatCurrency(data.equity,          sym) },
      ],
      [
        { label: 'Total Assets:',      value: formatCurrency(data.assets.total,      sym) },
        { label: 'Total Liabilities:', value: formatCurrency(data.liabilities.total, sym) },
        { label: 'Net Equity:',        value: formatCurrency(data.equity,            sym) },
      ],
      bizSettings?.businessName,
      (bizSettings as { businessLogoBase64?: string })?.businessLogoBase64,
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center">
        <h3 className="text-sm font-semibold text-slate-300">Balance Sheet (Current Snapshot)</h3>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={hasFeature(licensePay,'data-export') ? handleExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={!data} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download className="w-3 h-3" /> : <Lock className="w-3 h-3" />} CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? handlePdfExport : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={!data} className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white disabled:opacity-40 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <FileDown className="w-3 h-3" /> : <Lock className="w-3 h-3" />} PDF
          </button>
        </div>
      </div>

      {isLoading ? <div className="flex justify-center py-12"><Spinner size={32} /></div> : data && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Assets */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 bg-emerald-900/30 border-b border-slate-800">
              <h4 className="text-sm font-semibold text-emerald-300">Assets</h4>
            </div>
            <div className="divide-y divide-slate-800">
              <div className="flex justify-between px-5 py-3">
                <span className="text-sm text-slate-400">Inventory Value</span>
                <span className="text-sm tabular-nums text-white">{formatCurrency(data.assets.inventoryValue, '₹')}</span>
              </div>
              <div className="flex justify-between px-5 py-3">
                <span className="text-sm text-slate-400">Customer Receivables</span>
                <span className="text-sm tabular-nums text-white">{formatCurrency(data.assets.receivables, '₹')}</span>
              </div>
              <div className="flex justify-between px-5 py-3">
                <span className="text-sm text-slate-400">Opening Balances Owed</span>
                <span className="text-sm tabular-nums text-white">{formatCurrency(data.assets.openingBalances, '₹')}</span>
              </div>
              <div className="flex justify-between px-5 py-3 bg-emerald-900/20">
                <span className="text-sm font-bold text-emerald-300">Total Assets</span>
                <span className="text-sm font-bold tabular-nums text-emerald-300">{formatCurrency(data.assets.total, '₹')}</span>
              </div>
            </div>
          </div>

          {/* Liabilities */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 bg-red-900/30 border-b border-slate-800">
              <h4 className="text-sm font-semibold text-red-300">Liabilities</h4>
            </div>
            <div className="divide-y divide-slate-800">
              <div className="flex justify-between px-5 py-3">
                <span className="text-sm text-slate-400">Supplier Payables</span>
                <span className="text-sm tabular-nums text-white">{formatCurrency(data.liabilities.payables, '₹')}</span>
              </div>
              <div className="flex justify-between px-5 py-3">
                <span className="text-sm text-slate-400">Opening Balances Owed</span>
                <span className="text-sm tabular-nums text-white">{formatCurrency(data.liabilities.openingBalances, '₹')}</span>
              </div>
              <div className="flex justify-between px-5 py-3 bg-red-900/20">
                <span className="text-sm font-bold text-red-300">Total Liabilities</span>
                <span className="text-sm font-bold tabular-nums text-red-300">{formatCurrency(data.liabilities.total, '₹')}</span>
              </div>
            </div>
          </div>

          {/* Equity */}
          <div className={`bg-slate-900 border rounded-xl overflow-hidden ${data.equity >= 0 ? 'border-emerald-800' : 'border-red-800'}`}>
            <div className={`px-5 py-3 border-b border-slate-800 ${data.equity >= 0 ? 'bg-indigo-900/30' : 'bg-red-900/30'}`}>
              <h4 className={`text-sm font-semibold ${data.equity >= 0 ? 'text-indigo-300' : 'text-red-300'}`}>Net Equity</h4>
            </div>
            <div className="flex flex-col items-center justify-center py-10">
              <p className={`text-4xl font-bold tabular-nums ${data.equity >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {formatCurrency(Math.abs(data.equity), '₹')}
              </p>
              <p className="text-xs text-slate-500 mt-2">{data.equity >= 0 ? 'Assets exceed liabilities' : 'Liabilities exceed assets'}</p>
              <p className="text-xs font-mono text-slate-600 mt-4">{data.assets.total} − {data.liabilities.total}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function DateFilter({ from, to, onFrom, onTo }: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <label className="text-xs text-slate-400">From</label>
        <input type="date" value={from} onChange={(e) => onFrom(e.target.value)} className="input text-xs" />
      </div>
      <div className="flex items-center gap-2">
        <label className="text-xs text-slate-400">To</label>
        <input type="date" value={to} onChange={(e) => onTo(e.target.value)} className="input text-xs" />
      </div>
    </>
  )
}

type InvoiceRow = { id: number; no: string; date: string; name?: string; total: number; status: string }
function SimpleInvoiceTable({ rows, loading }: { rows: InvoiceRow[]; loading: boolean }) {
  return (
    <div className="rounded-xl border border-slate-800 overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-slate-900 border-b border-slate-800">
          <tr>
            <th className="text-left px-4 py-2.5 font-medium text-slate-400">Invoice #</th>
            <th className="text-left px-4 py-2.5 font-medium text-slate-400">Date</th>
            <th className="text-right px-4 py-2.5 font-medium text-slate-400">Total</th>
            <th className="text-center px-4 py-2.5 font-medium text-slate-400">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {loading && <tr><td colSpan={4} className="text-center py-8"><Spinner /></td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={4} className="text-center py-8 text-slate-500">No records in this period</td></tr>}
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-slate-900/50">
              <td className="px-4 py-2.5 font-mono text-indigo-400">{r.no}</td>
              <td className="px-4 py-2.5 text-slate-300">{r.date}</td>
              <td className="px-4 py-2.5 text-right font-medium text-white tabular-nums">{formatCurrency(r.total, '₹')}</td>
              <td className="px-4 py-2.5 text-center">
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ring-1 ${r.status === 'paid' ? 'bg-green-900/30 text-green-400 ring-green-800' : r.status === 'cancelled' ? 'bg-red-900/30 text-red-400 ring-red-800' : 'bg-yellow-900/30 text-yellow-400 ring-yellow-800'}`}>{r.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// --- Main component ---
// ── GST Filing Tab ──────────────────────────────────────────────────────────

function GstFilingTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())

  const { data, isLoading, error } = trpc.reports.gstr1Export.useQuery({ from: dateFrom, to: dateTo })

  const downloadJson = () => {
    if (!data) return
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = `GSTR1_${dateFrom}_${dateTo}.json`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 200)
  }

  const downloadB2bCsv = () => {
    if (!data) return
    downloadCsv(
      data.b2b.map((r) => ({
        'Invoice No':     r.invoiceNo,
        'Invoice Date':   r.invoiceDate,
        'Customer Name':  r.customerName,
        'GSTIN':          r.gstin,
        'Taxable Value':  (r.taxableValue / 100).toFixed(2),
        'CGST':           (r.cgst / 100).toFixed(2),
        'SGST':           (r.sgst / 100).toFixed(2),
        'IGST':           (r.igst / 100).toFixed(2),
        'Tax Amount':     (r.taxAmount / 100).toFixed(2),
        'Invoice Value':  (r.invoiceValue / 100).toFixed(2),
      })),
      `GSTR1_B2B_${dateFrom}_${dateTo}`,
    )
  }

  const downloadHsnCsv = () => {
    if (!data) return
    downloadCsv(
      data.hsnSummary.map((r) => ({
        'HSN Code':       r.hsnCode,
        'Tax Rate (%)':   (r.taxRate / 100).toFixed(0),
        'Total Qty':      r.totalQty.toFixed(2),
        'Taxable Value':  (r.taxableValue / 100).toFixed(2),
        'CGST':           (r.cgst / 100).toFixed(2),
        'SGST':           (r.sgst / 100).toFixed(2),
        'IGST':           (r.igst / 100).toFixed(2),
        'Total Tax':      (r.totalTax / 100).toFixed(2),
        'Invoice Value':  (r.totalValue / 100).toFixed(2),
      })),
      `GSTR1_HSN_${dateFrom}_${dateTo}`,
    )
  }

  return (
    <div className="space-y-5">
      {/* Date range + export controls */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs text-slate-400 mb-1">From</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input" />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">To</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input" />
        </div>
        <div className="flex gap-2 ml-auto">
          <button onClick={hasFeature(licensePay,'data-export') ? downloadB2bCsv : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={!data || data.b2b.length === 0} className={`flex items-center gap-2 px-3 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg disabled:opacity-40 transition-colors border border-slate-700 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download size={14} /> : <Lock size={14} />} B2B CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? downloadHsnCsv : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={!data || data.hsnSummary.length === 0} className={`flex items-center gap-2 px-3 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg disabled:opacity-40 transition-colors border border-slate-700 ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <Download size={14} /> : <Lock size={14} />} HSN CSV
          </button>
          <button onClick={hasFeature(licensePay,'data-export') ? downloadJson : () => addToast({type:'error',title:'Premium Feature',message:'Data export requires a premium license.'})} disabled={!data} className={`flex items-center gap-2 px-3 py-2 text-sm text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-40 transition-colors ${!hasFeature(licensePay,'data-export') ? 'opacity-50 cursor-not-allowed' : ''}`} title={!hasFeature(licensePay,'data-export') ? 'Premium: data export' : undefined}>
            {hasFeature(licensePay,'data-export') ? <FileDown size={14} /> : <Lock size={14} />} Export JSON
          </button>
        </div>
      </div>

      {isLoading && <div className="flex justify-center py-16"><Spinner /></div>}
      {error && <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3 text-sm text-amber-300">{error.message}</div>}

      {data && !isLoading && (
        <div className="space-y-6">
          {/* Summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-4">
            <KpiCard label="Total Invoices"   value={String(data.summary.invoiceCount)} />
            <KpiCard label="Taxable Value"    value={formatCurrency(data.summary.totalTaxable, '₹')} />
            <KpiCard label="CGST"             value={formatCurrency(data.summary.totalCgst, '₹')} />
            <KpiCard label="SGST"             value={formatCurrency(data.summary.totalSgst, '₹')} />
            <KpiCard label="IGST"             value={formatCurrency(data.summary.totalIgst, '₹')} />
            <KpiCard label="Total GST"        value={formatCurrency(data.summary.totalTax, '₹')} />
            <KpiCard label="Invoice Value"    value={formatCurrency(data.summary.totalValue, '₹')} />
          </div>

          {/* B2B Invoices */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-300">B2B Invoices ({data.b2b.length})</h3>
              <p className="text-xs text-slate-500">Customers with GSTIN</p>
            </div>
            {data.b2b.length === 0 ? (
              <div className="text-center py-8 text-sm text-slate-500">No B2B invoices in this period</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-800">
                    <tr>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">Invoice No</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">Date</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">Customer</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">GSTIN</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Taxable</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">CGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">SGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">IGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Tax</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {data.b2b.map((r) => (
                      <tr key={r.invoiceNo} className="hover:bg-slate-800/50">
                        <td className="px-4 py-2 text-white font-medium">{r.invoiceNo}</td>
                        <td className="px-4 py-2 text-slate-300">{fmtDate(r.invoiceDate)}</td>
                        <td className="px-4 py-2 text-slate-300">{r.customerName}</td>
                        <td className="px-4 py-2 text-slate-400 font-mono text-xs">{r.gstin}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-slate-300">{formatCurrency(r.taxableValue, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.cgst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.sgst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.igst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.taxAmount, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-white">{formatCurrency(r.invoiceValue, '₹')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* HSN Summary */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-300">HSN Summary</h3>
            </div>
            {data.hsnSummary.length === 0 ? (
              <div className="text-center py-8 text-sm text-slate-500">No HSN data in this period</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-800">
                    <tr>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">HSN Code</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Tax Rate</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Qty</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Taxable</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">CGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">SGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">IGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Total Tax</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {data.hsnSummary.map((r) => (
                      <tr key={`${r.hsnCode}-${r.taxRate}`} className="hover:bg-slate-800/50">
                        <td className="px-4 py-2 text-white font-mono">{r.hsnCode}</td>
                        <td className="px-4 py-2 text-right text-slate-300">{(r.taxRate / 100).toFixed(0)}%</td>
                        <td className="px-4 py-2 text-right tabular-nums text-slate-300">{r.totalQty.toFixed(2)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-slate-300">{formatCurrency(r.taxableValue, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.cgst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.sgst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.igst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-white">{formatCurrency(r.totalTax, '₹')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* B2C summary */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-300 mb-1">B2C Summary</h3>
            <p className="text-xs text-slate-500">{data.b2c.length} invoices to unregistered customers &nbsp;·&nbsp; Taxable: {formatCurrency(data.b2c.reduce((s, r) => s + r.taxableValue, 0), '₹')} &nbsp;·&nbsp; CGST: {formatCurrency(data.b2c.reduce((s, r) => s + r.cgst, 0), '₹')} &nbsp;·&nbsp; SGST: {formatCurrency(data.b2c.reduce((s, r) => s + r.sgst, 0), '₹')} &nbsp;·&nbsp; IGST: {formatCurrency(data.b2c.reduce((s, r) => s + r.igst, 0), '₹')}</p>
          </div>
        </div>
      )}
    </div>
  )
}

// ── GST Returns Tab (GSTR-1 / GSTR-3B) ──────────────────────────────────────

/** Paisa → rupees rounded to 2 decimals (for JSON/CSV exports). */
const toRupees = (paisa: number) => Number((paisa / 100).toFixed(2))

function downloadJsonFile(payload: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href = url; a.download = filename.endsWith('.json') ? filename : `${filename}.json`
  document.body.appendChild(a); a.click(); document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 200)
}

function GstReturnsTab() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())

  const { data: gstr1,  isLoading: loading1,  error: error1  } = trpc.reports.gstr1.useQuery({ from: dateFrom, to: dateTo })
  const { data: gstr3b, isLoading: loading3b, error: error3b } = trpc.reports.gstr3b.useQuery({ from: dateFrom, to: dateTo })

  const canExport = hasFeature(licensePay, 'data-export')
  const premiumToast = () => addToast({ type: 'error', title: 'Premium Feature', message: 'Data export requires a premium license.' })

  const exportGstr1Csv = () => {
    if (!gstr1) return
    const rows = [
      ...gstr1.b2b.flatMap((inv) => {
        const supplyType = inv.rateWise.some((r) => r.igst > 0) ? 'Inter-State' : 'Intra-State'
        return inv.rateWise.map((r) => ({
          'Section':        'B2B',
          'GSTIN':          inv.gstin,
          'Customer Name':  inv.customerName,
          'Invoice No':     inv.invoiceNo,
          'Invoice Date':   inv.invoiceDate,
          'Place of Supply': inv.placeOfSupply,
          'Supply Type':    supplyType,
          'Tax Rate (%)':   r.taxRate,
          'Taxable Value':  toRupees(r.taxableValue).toFixed(2),
          'IGST':           toRupees(r.igst).toFixed(2),
          'CGST':           toRupees(r.cgst).toFixed(2),
          'SGST':           toRupees(r.sgst).toFixed(2),
          'Invoice Value':  toRupees(inv.invoiceValue).toFixed(2),
        }))
      }),
      ...gstr1.b2cs.map((r) => ({
        'Section':        'B2CS',
        'GSTIN':          '',
        'Customer Name':  '',
        'Invoice No':     '',
        'Invoice Date':   '',
        'Place of Supply': '',
        'Supply Type':    r.interState ? 'Inter-State' : 'Intra-State',
        'Tax Rate (%)':   r.taxRate,
        'Taxable Value':  toRupees(r.taxableValue).toFixed(2),
        'IGST':           toRupees(r.igst).toFixed(2),
        'CGST':           toRupees(r.cgst).toFixed(2),
        'SGST':           toRupees(r.sgst).toFixed(2),
        'Invoice Value':  '',
      })),
    ]
    if (rows.length === 0) { addToast({ type: 'error', title: 'Nothing to export', message: 'No invoices in this period.' }); return }
    downloadCsv(rows, `GSTR1_${dateFrom}_${dateTo}`)
  }

  const exportGstr1Json = () => {
    if (!gstr1) return
    downloadJsonFile({
      period: gstr1.period,
      b2b: gstr1.b2b.map((inv) => ({
        gstin:         inv.gstin,
        customerName:  inv.customerName,
        invoiceNo:     inv.invoiceNo,
        invoiceDate:   inv.invoiceDate,
        placeOfSupply: inv.placeOfSupply,
        invoiceValue:  toRupees(inv.invoiceValue),
        rateWise: inv.rateWise.map((r) => ({
          taxRate:      r.taxRate,
          taxableValue: toRupees(r.taxableValue),
          igst:         toRupees(r.igst),
          cgst:         toRupees(r.cgst),
          sgst:         toRupees(r.sgst),
        })),
      })),
      b2cs: gstr1.b2cs.map((r) => ({
        taxRate:      r.taxRate,
        interState:   r.interState,
        taxableValue: toRupees(r.taxableValue),
        igst:         toRupees(r.igst),
        cgst:         toRupees(r.cgst),
        sgst:         toRupees(r.sgst),
      })),
      summary: {
        totalInvoices: gstr1.summary.totalInvoices,
        totalTaxable:  toRupees(gstr1.summary.totalTaxable),
        totalTax:      toRupees(gstr1.summary.totalTax),
        totalValue:    toRupees(gstr1.summary.totalValue),
      },
    }, `GSTR1_${dateFrom}_${dateTo}`)
  }

  const exportGstr3bJson = () => {
    if (!gstr3b) return
    const heads = (h: { taxableValue: number; igst: number; cgst: number; sgst: number }) => ({
      taxableValue: toRupees(h.taxableValue), igst: toRupees(h.igst), cgst: toRupees(h.cgst), sgst: toRupees(h.sgst),
    })
    downloadJsonFile({
      period:     gstr3b.period,
      outward:    heads(gstr3b.outward),
      inwardITC:  heads(gstr3b.inwardITC),
      netPayable: { igst: toRupees(gstr3b.netPayable.igst), cgst: toRupees(gstr3b.netPayable.cgst), sgst: toRupees(gstr3b.netPayable.sgst) },
    }, `GSTR3B_${dateFrom}_${dateTo}`)
  }

  const exportBtn = (label: string, onClick: () => void, disabled: boolean, primary = false) => (
    <button
      onClick={canExport ? onClick : premiumToast}
      disabled={disabled}
      className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg disabled:opacity-40 transition-colors ${primary ? 'text-white bg-indigo-600 hover:bg-indigo-500' : 'text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700'} ${!canExport ? 'opacity-50 cursor-not-allowed' : ''}`}
      title={!canExport ? 'Premium: data export' : undefined}
    >
      {canExport ? (primary ? <FileDown size={14} /> : <Download size={14} />) : <Lock size={14} />} {label}
    </button>
  )

  const b2csTotals = (gstr1?.b2cs ?? []).reduce(
    (acc, r) => ({ taxableValue: acc.taxableValue + r.taxableValue, igst: acc.igst + r.igst, cgst: acc.cgst + r.cgst, sgst: acc.sgst + r.sgst }),
    { taxableValue: 0, igst: 0, cgst: 0, sgst: 0 },
  )

  return (
    <div className="space-y-5">
      <h3 className="text-sm font-semibold text-slate-300">GST Returns (GSTR-1 / GSTR-3B)</h3>

      {/* Date range + export controls */}
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs text-slate-400 mb-1">From</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input" />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">To</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input" />
        </div>
        <div className="flex gap-2 ml-auto">
          {exportBtn('Export GSTR-1 CSV',  exportGstr1Csv,  !gstr1)}
          {exportBtn('Export GSTR-1 JSON', exportGstr1Json, !gstr1, true)}
          {exportBtn('Export GSTR-3B JSON', exportGstr3bJson, !gstr3b, true)}
        </div>
      </div>

      {(loading1 || loading3b) && <div className="flex justify-center py-16"><Spinner /></div>}
      {error1  && <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3 text-sm text-amber-300">{error1.message}</div>}
      {error3b && <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3 text-sm text-amber-300">{error3b.message}</div>}

      {gstr1 && !loading1 && (
        <div className="space-y-6">
          {/* GSTR-1 summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard label="Total Invoices" value={String(gstr1.summary.totalInvoices)} />
            <KpiCard label="Taxable Value"  value={formatCurrency(gstr1.summary.totalTaxable, '₹')} />
            <KpiCard label="Total Tax"      value={formatCurrency(gstr1.summary.totalTax, '₹')} />
            <KpiCard label="Invoice Value"  value={formatCurrency(gstr1.summary.totalValue, '₹')} />
          </div>

          {/* B2B (rate-wise) */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-300">GSTR-1 B2B ({gstr1.b2b.length} invoices)</h3>
              <p className="text-xs text-slate-500">Registered customers, rate-wise</p>
            </div>
            {gstr1.b2b.length === 0 ? (
              <div className="text-center py-8 text-sm text-slate-500">No B2B invoices in this period</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-800">
                    <tr>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">Invoice No</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">Date</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">Customer</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">GSTIN</th>
                      <th className="text-center px-4 py-2 text-slate-400 font-medium">POS</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Rate</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Taxable</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">IGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">CGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">SGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Invoice Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {gstr1.b2b.flatMap((inv) =>
                      inv.rateWise.map((r, ri) => (
                        <tr key={`${inv.invoiceNo}-${r.taxRate}`} className="hover:bg-slate-800/50">
                          <td className="px-4 py-2 text-white font-medium">{ri === 0 ? inv.invoiceNo : ''}</td>
                          <td className="px-4 py-2 text-slate-300">{ri === 0 ? fmtDate(inv.invoiceDate) : ''}</td>
                          <td className="px-4 py-2 text-slate-300">{ri === 0 ? inv.customerName : ''}</td>
                          <td className="px-4 py-2 text-slate-400 font-mono text-xs">{ri === 0 ? inv.gstin : ''}</td>
                          <td className="px-4 py-2 text-center text-slate-400 font-mono text-xs">{ri === 0 ? inv.placeOfSupply : ''}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-slate-300">{r.taxRate}%</td>
                          <td className="px-4 py-2 text-right tabular-nums text-slate-300">{formatCurrency(r.taxableValue, '₹')}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.igst, '₹')}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.cgst, '₹')}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.sgst, '₹')}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-white">{ri === 0 ? formatCurrency(inv.invoiceValue, '₹') : ''}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* B2CS (consolidated) */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-300">GSTR-1 B2CS (consolidated)</h3>
              <p className="text-xs text-slate-500">Unregistered customers, grouped by rate &amp; supply type</p>
            </div>
            {gstr1.b2cs.length === 0 ? (
              <div className="text-center py-8 text-sm text-slate-500">No B2C sales in this period</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-slate-800">
                    <tr>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Rate</th>
                      <th className="text-left px-4 py-2 text-slate-400 font-medium">Supply Type</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">Taxable</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">IGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">CGST</th>
                      <th className="text-right px-4 py-2 text-slate-400 font-medium">SGST</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {gstr1.b2cs.map((r) => (
                      <tr key={`${r.taxRate}-${r.interState}`} className="hover:bg-slate-800/50">
                        <td className="px-4 py-2 text-right tabular-nums text-slate-300">{r.taxRate}%</td>
                        <td className="px-4 py-2 text-slate-300">{r.interState ? 'Inter-State' : 'Intra-State'}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-slate-300">{formatCurrency(r.taxableValue, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.igst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.cgst, '₹')}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(r.sgst, '₹')}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-900 border-t border-slate-800">
                    <tr>
                      <td colSpan={2} className="px-4 py-2 text-slate-400">Total</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-white">{formatCurrency(b2csTotals.taxableValue, '₹')}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-amber-400">{formatCurrency(b2csTotals.igst, '₹')}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-amber-400">{formatCurrency(b2csTotals.cgst, '₹')}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-amber-400">{formatCurrency(b2csTotals.sgst, '₹')}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GSTR-3B summary card */}
      {gstr3b && !loading3b && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-800">
            <h3 className="text-sm font-semibold text-slate-300">GSTR-3B Summary</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-800">
                <tr>
                  <th className="text-left px-4 py-2 text-slate-400 font-medium">Table</th>
                  <th className="text-right px-4 py-2 text-slate-400 font-medium">Taxable Value</th>
                  <th className="text-right px-4 py-2 text-slate-400 font-medium">IGST</th>
                  <th className="text-right px-4 py-2 text-slate-400 font-medium">CGST</th>
                  <th className="text-right px-4 py-2 text-slate-400 font-medium">SGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                <tr className="hover:bg-slate-800/50">
                  <td className="px-4 py-2 text-slate-300">3.1(a) Outward taxable supplies</td>
                  <td className="px-4 py-2 text-right tabular-nums text-white">{formatCurrency(gstr3b.outward.taxableValue, '₹')}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(gstr3b.outward.igst, '₹')}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(gstr3b.outward.cgst, '₹')}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-amber-400">{formatCurrency(gstr3b.outward.sgst, '₹')}</td>
                </tr>
                <tr className="hover:bg-slate-800/50">
                  <td className="px-4 py-2 text-slate-300">4(A)(5) Eligible ITC — all other</td>
                  <td className="px-4 py-2 text-right tabular-nums text-white">{formatCurrency(gstr3b.inwardITC.taxableValue, '₹')}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-400">{formatCurrency(gstr3b.inwardITC.igst, '₹')}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-400">{formatCurrency(gstr3b.inwardITC.cgst, '₹')}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-400">{formatCurrency(gstr3b.inwardITC.sgst, '₹')}</td>
                </tr>
              </tbody>
              <tfoot className="bg-indigo-900/20 border-t border-slate-800">
                <tr>
                  <td className="px-4 py-2.5 font-semibold text-indigo-300">Net Tax Payable</td>
                  <td className="px-4 py-2.5" />
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums text-indigo-300">{formatCurrency(gstr3b.netPayable.igst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums text-indigo-300">{formatCurrency(gstr3b.netPayable.cgst, '₹')}</td>
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums text-indigo-300">{formatCurrency(gstr3b.netPayable.sgst, '₹')}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Reports() {
  const [tab, setTab] = useState<Tab>('overview')

  return (
    <div className="page">
      <PageHeader title="Reports" subtitle="Analytics, GST, cash, inventory, and account snapshots" />

      <TabBar tabs={TABS} active={tab} onChange={setTab} />

      {tab === 'overview'    && <OverviewTab />}
      {tab === 'pl'          && <PLTab />}
      {tab === 'sales'       && <SalesTab />}
      {tab === 'purchases'   && <PurchasesTab />}
      {tab === 'aging'       && <AgingTab />}
      {tab === 'inventory'   && <InventoryTab />}
      {tab === 'tax'         && <TaxTab />}
      {tab === 'gst-filing'  && <GstFilingTab />}
      {tab === 'gst-returns' && <GstReturnsTab />}
      {tab === 'expenses'    && <ExpensesTab />}
      {tab === 'cash'        && <DailyCashTab />}
      {tab === 'balance'     && <BalanceSheetTab />}
    </div>
  )
}

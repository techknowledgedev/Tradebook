import { useState }     from 'react'
import { useNavigate }  from 'react-router-dom'
import { trpc }         from '@/trpc'
import { todayISO, firstDayOfMonth, formatCurrency, fmtCompact } from '@tradebook/shared'
import {
  TrendingUp, TrendingDown, ShoppingCart, Package, Calendar,
  Users, Truck, AlertTriangle, BarChart2, Receipt,
  ArrowRight, Wallet, Archive,
} from 'lucide-react'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar,
} from 'recharts'

export default function Dashboard() {
  const navigate = useNavigate()
  const [from, setFrom] = useState(firstDayOfMonth())
  const [to, setTo]     = useState(todayISO())

  const { data, isLoading }         = trpc.reports.dashboard.useQuery({ from, to })
  const { data: trend = [] }        = trpc.reports.salesTrend.useQuery({ from, to })
  const { data: topProds = [] }     = trpc.reports.topProducts.useQuery({ from, to, limit: 5 })
  const { data: lowStockItems = [] } = trpc.inventory.lowStock.useQuery()
  const { data: customerData }      = trpc.customers.list.useQuery({ page: 1, perPage: 1 })
  const { data: productData }       = trpc.products.list.useQuery({ page: 1, perPage: 1 })
  const { data: supplierData }      = trpc.suppliers.list.useQuery({ page: 1, perPage: 1 })

  const kpis = [
    {
      label:  'Revenue (Period)',
      value:  data ? formatCurrency(data.totalRevenue, 'Rs.') : '—',
      icon:   TrendingUp,
      color:  'text-emerald-400',
      bg:     'bg-emerald-500/10',
      border: 'border-emerald-500/20',
    },
    {
      label:  'Gross Profit',
      value:  data ? formatCurrency(data.grossProfit, 'Rs.') : '—',
      icon:   data && data.grossProfit < 0 ? TrendingDown : TrendingUp,
      color:  data && data.grossProfit < 0 ? 'text-red-400' : 'text-teal-400',
      bg:     data && data.grossProfit < 0 ? 'bg-red-500/10'  : 'bg-teal-500/10',
      border: data && data.grossProfit < 0 ? 'border-red-500/20' : 'border-teal-500/20',
    },
    {
      label:  'Net Profit',
      value:  data ? formatCurrency(data.netProfit, 'Rs.') : '—',
      icon:   data && data.netProfit < 0 ? TrendingDown : TrendingUp,
      color:  data && data.netProfit < 0 ? 'text-red-400' : 'text-indigo-400',
      bg:     data && data.netProfit < 0 ? 'bg-red-500/10' : 'bg-indigo-500/10',
      border: data && data.netProfit < 0 ? 'border-red-500/20' : 'border-indigo-500/20',
    },
    {
      label:  'Purchases (Period)',
      value:  data ? formatCurrency(data.totalPurchases, 'Rs.') : '—',
      icon:   ShoppingCart,
      color:  'text-blue-400',
      bg:     'bg-blue-500/10',
      border: 'border-blue-500/20',
    },
    {
      label:  'Expenses (Period)',
      value:  data ? formatCurrency(data.totalExpenses, 'Rs.') : '—',
      icon:   Wallet,
      color:  'text-orange-400',
      bg:     'bg-orange-500/10',
      border: 'border-orange-500/20',
    },
    {
      label:  'Invoices',
      value:  data ? String(data.invoiceCount) : '—',
      icon:   Receipt,
      color:  'text-violet-400',
      bg:     'bg-violet-500/10',
      border: 'border-violet-500/20',
    },
    {
      label:  'Avg. Order Value',
      value:  data ? formatCurrency(data.averageOrder, 'Rs.') : '—',
      icon:   BarChart2,
      color:  'text-pink-400',
      bg:     'bg-pink-500/10',
      border: 'border-pink-500/20',
    },
    {
      label:  'Low Stock Items',
      value:  String(lowStockItems.length),
      icon:   AlertTriangle,
      color:  lowStockItems.length > 0 ? 'text-amber-400' : 'text-slate-400',
      bg:     lowStockItems.length > 0 ? 'bg-amber-500/10' : 'bg-slate-500/10',
      border: lowStockItems.length > 0 ? 'border-amber-500/20' : 'border-slate-700',
      onClick: () => navigate('/products'),
    },
  ]

  const systemStats = [
    { label: 'Total Products', value: productData?.total  ?? '—', icon: Archive,  color: 'text-sky-400',    onClick: () => navigate('/products') },
    { label: 'Total Customers', value: customerData?.total ?? '—', icon: Users,    color: 'text-violet-400', onClick: () => navigate('/customers') },
    { label: 'Total Suppliers', value: supplierData?.total ?? '—', icon: Truck,    color: 'text-blue-400',   onClick: () => navigate('/suppliers') },
  ]

  return (
    <div className="space-y-6">
      {/* Header + date range */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Dashboard</h2>
          <p className="text-sm text-slate-400 mt-0.5">Overview from {from} to {to}</p>
        </div>
        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-slate-400" />
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input text-sm px-2 py-1.5" />
          <span className="text-slate-500 text-xs">to</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input text-sm px-2 py-1.5" />
          <button onClick={() => { setFrom(firstDayOfMonth()); setTo(todayISO()) }} className="text-xs text-indigo-400 hover:text-indigo-300 ml-1">
            MTD
          </button>
        </div>
      </div>

      {/* KPI cards — 4 columns on large screens */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            onClick={kpi.onClick}
            className={`rounded-xl bg-slate-900 border ${kpi.border ?? 'border-slate-800'} p-4 flex items-center gap-3 ${kpi.onClick ? 'cursor-pointer hover:bg-slate-800/80 transition-colors' : ''}`}
          >
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${kpi.bg}`}>
              <kpi.icon size={18} className={kpi.color} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-slate-500 uppercase tracking-wide truncate">{kpi.label}</p>
              {isLoading
                ? <div className="h-5 w-20 rounded bg-slate-800 animate-pulse mt-1" />
                : <p className="text-base font-bold text-white tabular mt-0.5 truncate">{kpi.value}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* System overview stats */}
      <div className="grid grid-cols-3 gap-4">
        {systemStats.map((s) => (
          <button
            key={s.label}
            onClick={s.onClick}
            className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex items-center justify-between hover:bg-slate-800/80 transition-colors group text-left"
          >
            <div className="flex items-center gap-3">
              <s.icon size={16} className={s.color} />
              <span className="text-sm text-slate-400">{s.label}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-white">{s.value}</span>
              <ArrowRight size={12} className="text-slate-600 group-hover:text-slate-400 transition-colors" />
            </div>
          </button>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Sales Trend (takes 2/3 width) */}
        <div className="xl:col-span-2 rounded-xl bg-slate-900 border border-slate-800 p-6">
          <h3 className="text-sm font-semibold text-slate-300 mb-4">Sales Trend</h3>
          {trend.length === 0
            ? <div className="h-48 flex items-center justify-center text-slate-600 text-sm">No data for this period</div>
            : (
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={trend.map((r) => ({ date: r.date, Revenue: r.revenue }))}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#6366f1" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis tickFormatter={(v) => fmtCompact(v)} tick={{ fontSize: 10, fill: '#64748b' }} width={55} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, fontSize: 12 }}
                    formatter={(v: number) => [formatCurrency(v, 'Rs.'), 'Revenue']}
                  />
                  <Area type="monotone" dataKey="Revenue" stroke="#6366f1" strokeWidth={2} fill="url(#revGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            )
          }
        </div>

        {/* Top Products bar chart (1/3 width) */}
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-6">
          <h3 className="text-sm font-semibold text-slate-300 mb-4">Top Products (by Revenue)</h3>
          {topProds.length === 0
            ? <div className="h-48 flex items-center justify-center text-slate-600 text-sm">No data</div>
            : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={topProds.map((p) => ({ name: p.productName?.slice(0, 12) ?? p.sku, revenue: p.totalRevenue }))} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis type="number" tickFormatter={(v) => fmtCompact(v)} tick={{ fontSize: 9, fill: '#64748b' }} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 9, fill: '#94a3b8' }} width={80} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 8, fontSize: 11 }}
                    formatter={(v: number) => [formatCurrency(v, 'Rs.'), 'Revenue']}
                  />
                  <Bar dataKey="revenue" fill="#6366f1" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )
          }
        </div>
      </div>

      {/* Low stock alerts */}
      {lowStockItems.length > 0 && (
        <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={14} className="text-amber-400" />
              <h3 className="text-sm font-semibold text-amber-300">Low Stock Alerts ({lowStockItems.length})</h3>
            </div>
            <button onClick={() => navigate('/products')} className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1">
              View all <ArrowRight size={10} />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2">
            {lowStockItems.slice(0, 10).map((item) => (
              <div key={item.id} className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
                <p className="text-xs font-medium text-slate-200 truncate">{item.name}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">{item.sku}</p>
                <p className="text-xs text-amber-400 font-semibold mt-1">Qty: {item.quantity} / Min: {item.minStock}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

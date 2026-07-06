import { useState } from 'react'
import { Wallet, Lock, Unlock, TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, parseAmount, fmtDate } from '@tradebook/shared'
import Spinner from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import Pagination from '@/components/ui/Pagination'

/**
 * POS Day Close (Z-report).
 * Open a cash session with a float, watch live cash totals through the day,
 * then close by counting the drawer — variance is computed and archived.
 */
export default function DayClose() {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const [page, setPage] = useState(1)

  const { data: session, isLoading }  = trpc.cashSessions.current.useQuery(undefined, { refetchInterval: 30_000 })
  const { data: history }             = trpc.cashSessions.list.useQuery({ page, perPage: 10, search: '', sortBy: 'closedAt', sortDir: 'desc' })

  const [openingFloat, setOpeningFloat] = useState('')
  const [countedCash, setCountedCash]   = useState('')
  const [notes, setNotes]               = useState('')

  const openMutation = trpc.cashSessions.open.useMutation({
    onSuccess: () => { utils.cashSessions.current.invalidate(); setOpeningFloat(''); addToast({ type: 'success', title: 'Session opened' }) },
    onError:   (e) => addToast({ type: 'error', title: 'Could not open session', message: e.message }),
  })
  const closeMutation = trpc.cashSessions.close.useMutation({
    onSuccess: (closed) => {
      utils.cashSessions.current.invalidate(); utils.cashSessions.list.invalidate()
      setCountedCash(''); setNotes('')
      const v = (closed as { variance?: number })?.variance ?? 0
      addToast({
        type: v === 0 ? 'success' : 'info',
        title: 'Session closed',
        message: v === 0 ? 'Drawer balanced perfectly.' : `Variance: ${formatCurrency(v, '₹')}`,
      })
    },
    onError: (e) => addToast({ type: 'error', title: 'Could not close session', message: e.message }),
  })

  if (isLoading) return <div className="flex justify-center py-16"><Spinner /></div>

  const expected = session?.expectedCash ?? 0
  const countedPaisa = parseAmount(countedCash || '0')
  const liveVariance = countedCash === '' ? null : countedPaisa - expected

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Day Close</h2>
        <p className="text-sm text-slate-400 mt-0.5">Open a cash session, reconcile the drawer, archive Z-reports.</p>
      </div>

      {!session ? (
        /* ── No open session — open one ─────────────────────────────── */
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 max-w-lg space-y-4">
          <div className="flex items-center gap-2 text-slate-300"><Unlock size={16} /><p className="font-semibold">Open Cash Session</p></div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Opening Float (₹)</label>
            <input
              className="input w-full"
              placeholder="e.g. 2000"
              inputMode="decimal"
              value={openingFloat}
              onChange={(e) => setOpeningFloat(e.target.value)}
            />
            <p className="text-[11px] text-slate-500 mt-1">Cash placed in the drawer at the start of the day.</p>
          </div>
          <button
            className="btn-primary"
            disabled={openMutation.isPending}
            onClick={() => openMutation.mutate({ openingFloat: parseAmount(openingFloat || '0'), notes: '' })}
          >
            {openMutation.isPending ? 'Opening…' : 'Open Session'}
          </button>
        </div>
      ) : (
        /* ── Open session — live totals + close form ─────────────────── */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-400"><Wallet size={16} /><p className="font-semibold">Session Open</p></div>
              <p className="text-xs text-slate-500">since {fmtDate(session.openedAt)} {session.openedAt.slice(11, 16)}</p>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-400">Opening float</dt><dd className="text-white tabular-nums">{formatCurrency(session.openingFloat, '₹')}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400 flex items-center gap-1"><TrendingUp size={13} className="text-emerald-400" /> Cash sales</dt><dd className="text-emerald-400 tabular-nums">+{formatCurrency(session.cashSales, '₹')}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400 flex items-center gap-1"><TrendingDown size={13} className="text-rose-400" /> Cash purchases</dt><dd className="text-rose-400 tabular-nums">−{formatCurrency(session.cashPurchases, '₹')}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400 flex items-center gap-1"><TrendingDown size={13} className="text-rose-400" /> Cash expenses</dt><dd className="text-rose-400 tabular-nums">−{formatCurrency(session.cashExpenses, '₹')}</dd></div>
              <div className="flex justify-between border-t border-slate-700 pt-2 font-semibold"><dt className="text-slate-200">Expected in drawer</dt><dd className="text-white tabular-nums">{formatCurrency(expected, '₹')}</dd></div>
            </dl>
          </div>

          <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-slate-300"><Lock size={16} /><p className="font-semibold">Close Session (Z-Report)</p></div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Counted Cash (₹)</label>
              <input
                className="input w-full"
                placeholder="Count the drawer and enter the total"
                inputMode="decimal"
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
              />
            </div>
            {liveVariance !== null && (
              <div className={`flex items-center gap-2 text-sm rounded-lg px-3 py-2 ${liveVariance === 0 ? 'bg-emerald-900/20 text-emerald-300' : liveVariance > 0 ? 'bg-sky-900/20 text-sky-300' : 'bg-rose-900/20 text-rose-300'}`}>
                {liveVariance === 0 ? <Minus size={14} /> : liveVariance > 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {liveVariance === 0 ? 'Drawer balances exactly.' : liveVariance > 0 ? `Over by ${formatCurrency(liveVariance, '₹')}` : `Short by ${formatCurrency(-liveVariance, '₹')}`}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
              <input className="input w-full" placeholder="Optional — e.g. reason for variance" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
            </div>
            <button
              className="btn-primary"
              disabled={closeMutation.isPending || countedCash === ''}
              onClick={() => closeMutation.mutate({ countedCash: countedPaisa, notes })}
            >
              {closeMutation.isPending ? 'Closing…' : 'Close Session'}
            </button>
          </div>
        </div>
      )}

      {/* ── Z-report history ───────────────────────────────────────── */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-700/50"><p className="text-sm font-semibold text-slate-300">Closed Sessions</p></div>
        {!history?.rows.length ? (
          <EmptyState icon={Wallet} title="No closed sessions yet" message="Z-reports appear here after you close a session." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-slate-700/50">
                    <th className="px-4 py-2">Closed</th>
                    <th className="px-4 py-2 text-right">Float</th>
                    <th className="px-4 py-2 text-right">Cash Sales</th>
                    <th className="px-4 py-2 text-right">Purch.</th>
                    <th className="px-4 py-2 text-right">Expenses</th>
                    <th className="px-4 py-2 text-right">Expected</th>
                    <th className="px-4 py-2 text-right">Counted</th>
                    <th className="px-4 py-2 text-right">Variance</th>
                    <th className="px-4 py-2">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {history.rows.map((row) => (
                    <tr key={row.id} className="border-b border-slate-700/30 hover:bg-slate-700/20">
                      <td className="px-4 py-2.5 text-slate-300 whitespace-nowrap">{row.closedAt ? `${fmtDate(row.closedAt)} ${row.closedAt.slice(11, 16)}` : '—'}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(row.openingFloat, '₹')}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-400">{formatCurrency(row.cashSales, '₹')}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(row.cashPurchases, '₹')}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{formatCurrency(row.cashExpenses, '₹')}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-white font-medium">{formatCurrency(row.expectedCash, '₹')}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-white font-medium">{formatCurrency(row.countedCash, '₹')}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums font-semibold ${row.variance === 0 ? 'text-slate-400' : row.variance > 0 ? 'text-sky-400' : 'text-rose-400'}`}>
                        {row.variance === 0 ? '—' : formatCurrency(row.variance, '₹')}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400 max-w-[200px] truncate">{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2">
              <Pagination page={page} total={history.total} perPage={10} onPage={setPage} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

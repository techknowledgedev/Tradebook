import { useState } from 'react'
import { BellRing, BellOff, MessageSquare, MessageCircle, AlertCircle } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate } from '@tradebook/shared'
import Spinner from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import Pagination from '@/components/ui/Pagination'
import ConfirmDialog from '@/components/ui/ConfirmDialog'

const DEFAULT_TEMPLATE = 'Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}. Thank you!'

type OverdueRow = {
  invoiceId: number; invoiceNo: string; invoiceDate: string; dueDate: string | null
  total: number; amountPaid: number; balance: number; daysOverdue: number
  customerId: number | null; customerName: string | null; customerPhone: string | null
  reminderOptOut: boolean
}

function buildMessage(template: string, row: OverdueRow): string {
  return (template || DEFAULT_TEMPLATE)
    .replace(/\{\{name\}\}/g,    row.customerName ?? 'Customer')
    .replace(/\{\{invoice\}\}/g, row.invoiceNo)
    .replace(/\{\{amount\}\}/g,  formatCurrency(row.total, '₹'))
    .replace(/\{\{status\}\}/g,  `overdue by ${row.daysOverdue} day${row.daysOverdue === 1 ? '' : 's'}`)
    .replace(/\{\{balance\}\}/g, formatCurrency(row.balance, '₹'))
}

function overdueBadgeClass(days: number): string {
  if (days >= 60) return 'bg-red-900/40 text-red-300'
  if (days >= 30) return 'bg-red-900/25 text-red-400'
  if (days >= 7)  return 'bg-amber-900/25 text-amber-300'
  return 'bg-slate-700/50 text-slate-300'
}

export default function Reminders() {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const [page, setPage] = useState(1)
  const [includeOptedOut, setIncludeOptedOut] = useState(false)
  const [confirmBulk, setConfirmBulk] = useState(false)

  const { data, isLoading } = trpc.reminders.listOverdue.useQuery({ page, perPage: 25, includeOptedOut })
  const { data: settings }  = trpc.settings.get.useQuery()
  const smsApiKey   = (settings as Record<string, unknown> | undefined)?.smsApiKey   as string | undefined ?? ''
  const smsSenderId = (settings as Record<string, unknown> | undefined)?.smsSenderId as string | undefined ?? 'TRDBOK'
  const smsTemplate = (settings as Record<string, unknown> | undefined)?.smsTemplate as string | undefined ?? ''

  const setOptOut = trpc.reminders.setOptOut.useMutation({
    onSuccess: () => utils.reminders.listOverdue.invalidate(),
    onError:   (e) => addToast({ type: 'error', title: 'Could not update', message: e.message }),
  })

  const canSms = !!window.api && !!smsApiKey

  const sendSms = async (row: OverdueRow) => {
    if (!window.api || !row.customerPhone) return
    const res = await window.api.sendSms({
      apiKey: smsApiKey, senderId: smsSenderId, phone: row.customerPhone,
      message: buildMessage(smsTemplate, row),
    })
    if (res.ok) addToast({ type: 'success', title: `SMS sent to ${row.customerName ?? row.customerPhone}` })
    else addToast({ type: 'error', title: 'SMS failed', message: res.error })
  }

  const sendWhatsApp = (row: OverdueRow) => {
    if (!row.customerPhone) return
    const message = buildMessage(smsTemplate, row)
    if (window.api) {
      void window.api.shareWhatsApp(row.customerPhone, message)
    } else {
      const clean = row.customerPhone.replace(/\D/g, '')
      window.open(`https://wa.me/${clean}?text=${encodeURIComponent(message)}`, '_blank')
    }
  }

  const bulkRows = (data?.rows ?? []).filter((r) => r.customerPhone && !r.reminderOptOut).slice(0, 20)
  const sendAllWhatsApp = () => {
    bulkRows.forEach((row, i) => setTimeout(() => sendWhatsApp(row), i * 600))
    addToast({ type: 'success', title: `Opening WhatsApp for ${bulkRows.length} customer${bulkRows.length === 1 ? '' : 's'}` })
    setConfirmBulk(false)
  }

  if (isLoading) return <div className="flex justify-center py-16"><Spinner /></div>

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Payment Reminders</h2>
          <p className="text-sm text-slate-400 mt-0.5">Chase overdue invoices via SMS or WhatsApp.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg px-3 py-1.5 text-sm">
            <span className="text-slate-400">Overdue:</span> <span className="text-white font-semibold">{data?.summary.count ?? 0}</span>
          </div>
          <div className="bg-slate-800/60 border border-slate-700/50 rounded-lg px-3 py-1.5 text-sm">
            <span className="text-slate-400">Outstanding:</span> <span className="text-rose-400 font-semibold tabular-nums">{formatCurrency(data?.summary.totalOutstanding ?? 0, '₹')}</span>
          </div>
          <button
            className="btn-primary flex items-center gap-2"
            disabled={bulkRows.length === 0}
            onClick={() => setConfirmBulk(true)}
          >
            <MessageCircle size={15} /> Send All (WhatsApp)
          </button>
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-400 cursor-pointer w-fit">
        <input
          type="checkbox"
          className="rounded border-slate-600 bg-slate-700 text-indigo-500"
          checked={includeOptedOut}
          onChange={(e) => { setIncludeOptedOut(e.target.checked); setPage(1) }}
        />
        Include opted-out customers
      </label>

      {!canSms && (
        <div className="flex items-start gap-2 bg-slate-800/50 border border-slate-700/50 rounded-lg px-3 py-2 text-xs text-slate-400">
          <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
          SMS sending needs the desktop app with an SMS API key configured in Settings → SMS Gateway. WhatsApp works everywhere.
        </div>
      )}

      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl overflow-hidden">
        {!data?.rows.length ? (
          <EmptyState icon={BellRing} title="Nothing overdue" message="All invoices are paid or within their due dates. 🎉" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-slate-700/50">
                    <th className="px-4 py-2">Invoice</th>
                    <th className="px-4 py-2">Customer</th>
                    <th className="px-4 py-2">Phone</th>
                    <th className="px-4 py-2">Due Date</th>
                    <th className="px-4 py-2">Overdue</th>
                    <th className="px-4 py-2 text-right">Balance</th>
                    <th className="px-4 py-2 text-center">Remind</th>
                    <th className="px-4 py-2 text-center">Opt-out</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.invoiceId} className={`border-b border-slate-700/30 hover:bg-slate-700/20 ${row.reminderOptOut ? 'opacity-50' : ''}`}>
                      <td className="px-4 py-2.5 font-mono text-xs text-indigo-300">{row.invoiceNo}</td>
                      <td className="px-4 py-2.5 text-slate-200">{row.customerName ?? <span className="text-slate-500">Walk-in</span>}</td>
                      <td className="px-4 py-2.5 text-slate-400 font-mono text-xs">{row.customerPhone || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-300 whitespace-nowrap">{fmtDate(row.dueDate)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${overdueBadgeClass(row.daysOverdue)}`}>
                          {row.daysOverdue}d
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-white">{formatCurrency(row.balance, '₹')}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            title={!row.customerPhone ? 'No phone number' : !canSms ? 'SMS needs desktop app + API key' : 'Send SMS reminder'}
                            disabled={!row.customerPhone || !canSms}
                            onClick={() => void sendSms(row)}
                            className="p-1.5 rounded-lg bg-slate-700/60 hover:bg-slate-600 text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                          >
                            <MessageSquare size={14} />
                          </button>
                          <button
                            title={!row.customerPhone ? 'No phone number' : 'Send WhatsApp reminder'}
                            disabled={!row.customerPhone}
                            onClick={() => sendWhatsApp(row)}
                            className="p-1.5 rounded-lg bg-emerald-700/40 hover:bg-emerald-600/50 text-emerald-300 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                          >
                            <MessageCircle size={14} />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {row.customerId && (
                          <button
                            title={row.reminderOptOut ? 'Reminders off — click to re-enable' : 'Stop reminders for this customer'}
                            onClick={() => setOptOut.mutate({ customerId: row.customerId!, optOut: !row.reminderOptOut })}
                            className={`p-1.5 rounded-lg transition-colors ${row.reminderOptOut ? 'bg-rose-900/30 text-rose-400 hover:bg-rose-900/50' : 'bg-slate-700/60 text-slate-400 hover:bg-slate-600'}`}
                          >
                            {row.reminderOptOut ? <BellOff size={14} /> : <BellRing size={14} />}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2">
              <Pagination page={page} total={data.total} perPage={25} onPage={setPage} />
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmBulk}
        title="Send WhatsApp reminders?"
        message={`This opens WhatsApp with a pre-filled reminder for ${bulkRows.length} customer${bulkRows.length === 1 ? '' : 's'} (max 20 per batch). Continue?`}
        confirmLabel="Send All"
        onConfirm={sendAllWhatsApp}
        onCancel={() => setConfirmBulk(false)}
      />
    </div>
  )
}

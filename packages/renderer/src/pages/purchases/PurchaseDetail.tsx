import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, FileDown, Printer, Trash2, Plus, Lock } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate, parseAmount, todayISO } from '@tradebook/shared'
import Badge, { statusVariant } from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Spinner from '@/components/ui/Spinner'
import { generateInvoicePdf } from '@/utils/pdfExport'
import { useLicense, hasFeature } from '@/hooks/useLicense'

const paymentSchema = z.object({
  amount:    z.string().min(1, 'Required'),
  method:    z.enum(['cash', 'card', 'bank_transfer', 'cheque', 'credit_note']),
  paidAt:    z.string().min(1, 'Required'),
  reference: z.string().default(''),
  notes:     z.string().default(''),
})
type PaymentForm = z.infer<typeof paymentSchema>

export default function PurchaseDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate  = useNavigate()
  const addToast  = useUIStore((s) => s.addToast)
  const { payload: licensePay } = useLicense()
  const invoiceId = parseInt(id ?? '0', 10)
  const utils     = trpc.useUtils()

  const [showPay, setShowPay] = useState(false)
  const [showCancel, setShowCancel] = useState(false)

  const { data:   invoice, isLoading } = trpc.purchaseInvoices.byId.useQuery(
    { id: invoiceId }, { enabled: invoiceId > 0 },
  )
  const { data: pmts = [] } = trpc.payments.listByPurchase.useQuery(
    { invoiceId }, { enabled: invoiceId > 0 },
  )
  const { data: suppliers } = trpc.suppliers.list.useQuery({ page: 1, perPage: 200, search: '', sortBy: 'name', sortDir: 'asc' })
  const { data: settings  } = trpc.settings.get.useQuery()

  const handleDownloadPdf = () => {
    if (!invoice) return
    const supplier = suppliers?.rows.find((s) => s.id === invoice.supplierId)
    generateInvoicePdf(
      {
        type:           'purchase',
        invoiceNo:      invoice.invoiceNo,
        invoiceDate:    fmtDate(invoice.invoiceDate),
        partyName:      supplier?.name,
        subtotal:       invoice.subtotal,
        discountAmount: invoice.discountAmount,
        taxAmount:      invoice.taxAmount,
        total:          derivedTotal,
        amountPaid:     invoice.amountPaid,
        status:         balance <= 0 ? 'paid' : invoice.amountPaid > 0 ? 'partial' : 'confirmed',
        notes:          invoice.notes ?? undefined,
        currency:       (invoice as Record<string, unknown>).currency as string | undefined ?? 'INR',
        exchangeRate:   (invoice as Record<string, unknown>).exchangeRate as number | undefined ?? 1,
        items:          invoice.items.map((item) => ({
          productName:    item.productName,
          sku:            item.sku,
          unit:           item.unit,
          quantity:       item.quantity,
          unitPrice:      item.costPrice,
          discountAmount: item.discountAmount,
          taxAmount:      item.taxAmount,
          lineTotal:      item.lineTotal,
        })),
      },
      {
        name:           settings?.businessName   ?? '',
        address:        settings?.businessAddress ?? '',
        phone:          settings?.businessPhone   ?? '',
        email:          settings?.businessEmail   ?? '',
        taxId:          settings?.businessTaxId   ?? '',
        currencySymbol: settings?.currencySymbol  ?? 'Rs.',
        invoiceTerms:   settings?.invoiceTerms    ?? '',
        logo:           (settings as { businessLogoBase64?: string })?.businessLogoBase64 ?? undefined,
        invoiceTemplate:    (settings as Record<string, unknown>)?.invoiceTemplate    as 'classic' | 'modern' | 'minimal' | undefined || 'classic',
        invoiceAccentColor: (settings as Record<string, unknown>)?.invoiceAccentColor as string | undefined || undefined,
        invoiceFont:        (settings as Record<string, unknown>)?.invoiceFont         as 'helvetica' | 'courier' | 'times' | undefined || 'helvetica',
      },
    )
  }

  const cancelMut = trpc.purchaseInvoices.delete.useMutation({
    onSuccess: () => {
      addToast({ type: 'success', title: 'Invoice cancelled' })
      utils.purchaseInvoices.list.invalidate()
      navigate('/purchases')
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const paymentMut = trpc.payments.create.useMutation({
    onSuccess: () => {
      addToast({ type: 'success', title: 'Payment recorded' })
      utils.purchaseInvoices.byId.invalidate({ id: invoiceId })
      utils.payments.listByPurchase.invalidate({ invoiceId })
      setShowPay(false)
      form.reset()
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const form = useForm<PaymentForm>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { method: 'cash', paidAt: todayISO() },
  })

  const onSubmitPayment = (d: PaymentForm) => {
    paymentMut.mutate({
      referenceType: 'purchase',
      referenceId:   invoiceId,
      amount:        parseAmount(d.amount),
      method:        d.method,
      paidAt:        d.paidAt,
      reference:     d.reference,
      notes:         d.notes,
    })
  }

  if (isLoading) return <div className="flex items-center justify-center h-64"><Spinner size={32} /></div>
  if (!invoice) return <div className="p-6 text-slate-400">Invoice not found.</div>

  // Re-derive total from line items to correctly handle old invoices where discount wasn't applied
  const derivedTotal = invoice.items.reduce((s, i) => s + i.lineTotal, 0) - invoice.discountAmount + invoice.shippingCost
  const balance      = Math.max(0, derivedTotal - invoice.amountPaid)
  const currSym      = settings?.currencySymbol ?? 'Rs.'
  const bizLogo      = (settings as { businessLogoBase64?: string })?.businessLogoBase64
  const supplier     = suppliers?.rows.find((s) => s.id === invoice.supplierId)
  const payStatus    = balance <= 0 ? 'paid' : invoice.amountPaid > 0 ? 'partial' : 'pending'

  return (
    <div className="space-y-4">
      <div id="screen-invoice" className="space-y-3">
      {/* ── Invoice info bar ─────────────────────────────────────────── */}
      <div className="flex items-center gap-3 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3">
        <button onClick={() => navigate('/purchases')} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 shrink-0 transition-colors"><ArrowLeft size={18} /></button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-white">{invoice.invoiceNo}</h2>
            <Badge label={invoice.status} variant={statusVariant(invoice.status)} />
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {fmtDate(invoice.invoiceDate)}
            {supplier && <span className="text-slate-500"> · {supplier.name}</span>}
          </p>
        </div>
        <div className="flex items-center divide-x divide-slate-800 shrink-0">
          {[
            { label: 'Total',   value: formatCurrency(derivedTotal, currSym),       color: 'text-white' },
            { label: 'Paid',    value: formatCurrency(invoice.amountPaid, currSym), color: 'text-emerald-400' },
            { label: 'Balance', value: formatCurrency(balance, currSym),            color: balance > 0 ? 'text-amber-400' : 'text-slate-500' },
          ].map((s) => (
            <div key={s.label} className="px-4 text-right">
              <p className="text-[10px] text-slate-500 uppercase tracking-wide">{s.label}</p>
              <p className={`text-sm font-bold tabular-nums ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Action toolbar ───────────────────────────────────────────── */}
      <div className="flex items-center gap-1 flex-wrap bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
        {/* PDF group */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">PDF</span>
        {hasFeature(licensePay, 'data-export') ? (
          <button onClick={handleDownloadPdf} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors">
            <FileDown size={13} /> Download
          </button>
        ) : (
          <button disabled className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-800/50 rounded-lg cursor-not-allowed" title="Requires premium">
            <Lock size={13} /> Download
          </button>
        )}
        <div className="w-px h-5 bg-slate-700 mx-1.5" />
        {/* Print group */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">Print</span>
        <button onClick={() => window.print()} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors">
          <Printer size={13} /> Print
        </button>
        {/* Primary actions pushed to the right */}
        {invoice.status !== 'cancelled' && (
          <>
            <div className="w-px h-5 bg-slate-700 mx-1.5" />
            <div className="ml-auto flex items-center gap-1">
              <button onClick={() => setShowPay(true)} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
                <Plus size={13} /> Record Payment
              </button>
              <button onClick={() => setShowCancel(true)} className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-900/20 transition-colors">
                <Trash2 size={14} />
              </button>
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: invoice detail */}
        <div className="lg:col-span-2 space-y-4">
          {/* Supplier ref if present */}
          {invoice.supplierRef && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 flex items-center gap-3">
              <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Supplier Ref</span>
              <span className="text-sm text-slate-300 font-mono">{invoice.supplierRef}</span>
            </div>
          )}

          {/* Line items */}
          <div className="rounded-xl border border-slate-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 border-b border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-slate-400">Product</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Qty</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Cost</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Discount</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {invoice.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/50">
                    <td className="px-4 py-3">
                      <p className="text-white">{item.productName}</p>
                      <p className="text-xs text-slate-500">{item.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">{item.quantity} {item.unit}</td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">{formatCurrency(item.costPrice, 'Rs.')}</td>
                    <td className="px-4 py-3 text-right text-slate-400 tabular-nums">{item.discountAmount > 0 ? formatCurrency(item.discountAmount, 'Rs.') : '—'}</td>
                    <td className="px-4 py-3 text-right font-medium text-white tabular-nums">{formatCurrency(item.lineTotal, 'Rs.')}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-900 border-t border-slate-800">
                {invoice.discountAmount > 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-2 text-right text-slate-400 text-xs">Discount</td>
                    <td className="px-4 py-2 text-right text-rose-400 tabular-nums">−{formatCurrency(invoice.discountAmount, 'Rs.')}</td>
                  </tr>
                )}
                {invoice.shippingCost > 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-2 text-right text-slate-400 text-xs">Shipping</td>
                    <td className="px-4 py-2 text-right text-slate-300 tabular-nums">{formatCurrency(invoice.shippingCost, 'Rs.')}</td>
                  </tr>
                )}
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-right font-semibold text-slate-300">Grand Total</td>
                  <td className="px-4 py-3 text-right font-bold text-white tabular-nums">{formatCurrency(derivedTotal, 'Rs.')}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {invoice.notes && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Notes</p>
              <p className="text-sm text-slate-300">{invoice.notes}</p>
            </div>
          )}
        </div>

        {/* Right: payment history + supplier info */}
        <div className="space-y-4">
          {/* Supplier card */}
          {supplier && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-2">Supplier</p>
              <p className="text-sm font-semibold text-white">{supplier.name}</p>
              {supplier.phone && <p className="text-xs text-slate-400 mt-0.5">{supplier.phone}</p>}
              {supplier.address && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{supplier.address}</p>}
            </div>
          )}
          {/* Payment history */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Payment History</h3>
              {invoice.status !== 'cancelled' && (
                <button onClick={() => setShowPay(true)} className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors">+ Add</button>
              )}
            </div>
            {pmts.length === 0 ? (
              <p className="text-slate-500 text-xs px-4 py-4">No payments recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-800">
                {pmts.map((p) => (
                  <div key={p.id} className="px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white tabular-nums">{formatCurrency(p.amount, currSym)}</span>
                      <Badge label={p.method.replace('_', ' ')} variant="blue" />
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{fmtDate(p.paidAt)}{p.reference ? ` · ${p.reference}` : ''}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal open={showPay} onClose={() => setShowPay(false)} title="Record Payment" size="sm">
        <form onSubmit={form.handleSubmit(onSubmitPayment)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Amount *</label>
            <input {...form.register('amount')} placeholder="0.00" className="input w-full" />
            {form.formState.errors.amount && <p className="text-red-400 text-xs mt-1">{form.formState.errors.amount.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Method</label>
            <select {...form.register('method')} className="input w-full">
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
              <option value="credit_note">Credit Note</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Date *</label>
            <input {...form.register('paidAt')} type="date" className="input w-full" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Reference</label>
            <input {...form.register('reference')} placeholder="Cheque no, transaction ID…" className="input w-full" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowPay(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors">Cancel</button>
            <button type="submit" disabled={paymentMut.isPending} className="px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors disabled:opacity-50">
              {paymentMut.isPending ? 'Saving…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={showCancel}
        onCancel={() => setShowCancel(false)}
        onConfirm={() => cancelMut.mutate({ id: invoiceId })}
        title="Cancel Invoice"
        message={`Cancel invoice ${invoice.invoiceNo}? This cannot be undone.`}
        confirmLabel="Cancel Invoice"
        loading={cancelMut.isPending}
      />
      </div>{/* end #screen-invoice */}

      {/* ── PRINT ONLY: Professional purchase order layout ────────────────── */}
      <div id="print-invoice">
        {/* Header: business info + PO meta */}
        <div className="pi-header">
          <div className="pi-brand">
            {bizLogo && <img src={bizLogo} alt="Logo" className="pi-logo" />}
            <div>
              <strong className="pi-biz-name">{settings?.businessName ?? 'Business'}</strong>
              {settings?.businessAddress && <p className="pi-biz-addr">{settings.businessAddress}</p>}
              {(settings?.businessPhone || settings?.businessEmail) && (
                <p className="pi-biz-contact">{[settings?.businessPhone, settings?.businessEmail].filter(Boolean).join(' · ')}</p>
              )}
              {settings?.businessTaxId && <p className="pi-biz-tax">Tax ID: {settings.businessTaxId}</p>}
            </div>
          </div>
          <div className="pi-inv-meta">
            <div className="pi-inv-label">PURCHASE ORDER</div>
            <table className="pi-meta-table">
              <tbody>
                <tr><th>PO #</th><td>{invoice.invoiceNo}</td></tr>
                <tr><th>Date</th><td>{fmtDate(invoice.invoiceDate)}</td></tr>
                {invoice.supplierRef && <tr><th>Supplier Ref</th><td>{invoice.supplierRef}</td></tr>}
                <tr>
                  <th>Status</th>
                  <td><span className={`pi-payment-status pi-status-${payStatus}`}>{payStatus.toUpperCase()}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Supplier info */}
        {supplier && (
          <div className="pi-bill-to">
            <p className="pi-section-label">Supplier</p>
            <p className="pi-party-name">{supplier.name}</p>
            {supplier.address && <p className="pi-party-detail">{supplier.address}</p>}
            {supplier.phone && <p className="pi-party-detail">{supplier.phone}</p>}
            {supplier.taxId && <p className="pi-party-detail">Tax ID: {supplier.taxId}</p>}
          </div>
        )}

        {/* Line items */}
        <table className="pi-table">
          <thead>
            <tr>
              <th style={{ width: '38%' }}>Product</th>
              <th style={{ width: '10%' }} className="pi-right">Qty</th>
              <th style={{ width: '14%' }} className="pi-right">Cost Price</th>
              <th style={{ width: '14%' }} className="pi-right">Discount</th>
              <th style={{ width: '10%' }} className="pi-right">Tax</th>
              <th style={{ width: '14%' }} className="pi-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item, idx) => (
              <tr key={idx}>
                <td>
                  {item.productName}
                  {item.sku && <span className="pi-sku">{item.sku}</span>}
                </td>
                <td className="pi-right">{item.quantity} {item.unit}</td>
                <td className="pi-right">{formatCurrency(item.costPrice, currSym)}</td>
                <td className="pi-right">{item.discountAmount > 0 ? formatCurrency(item.discountAmount, currSym) : '—'}</td>
                <td className="pi-right">{item.taxAmount > 0 ? formatCurrency(item.taxAmount, currSym) : '—'}</td>
                <td className="pi-right pi-bold">{formatCurrency(item.lineTotal, currSym)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div className="pi-totals">
          <div className="pi-total-row"><span>Subtotal</span><span>{formatCurrency(invoice.subtotal, currSym)}</span></div>
          {invoice.discountAmount > 0 && (
            <div className="pi-total-row"><span>Discount</span><span>−{formatCurrency(invoice.discountAmount, currSym)}</span></div>
          )}
          {invoice.taxAmount > 0 && (
            <div className="pi-total-row"><span>Tax</span><span>{formatCurrency(invoice.taxAmount, currSym)}</span></div>
          )}
          {invoice.shippingCost > 0 && (
            <div className="pi-total-row"><span>Shipping</span><span>{formatCurrency(invoice.shippingCost, currSym)}</span></div>
          )}
          <div className="pi-total-row pi-grand-total"><span>Grand Total</span><span>{formatCurrency(derivedTotal, currSym)}</span></div>
          <div className="pi-total-row"><span>Amount Paid</span><span>{formatCurrency(invoice.amountPaid, currSym)}</span></div>
          {balance > 0 && (
            <div className="pi-total-row pi-balance"><span>Balance Due</span><span>{formatCurrency(balance, currSym)}</span></div>
          )}
        </div>

        {/* Notes */}
        {invoice.notes && (
          <div className="pi-footer-notes">
            <p className="pi-section-label">Notes</p>
            <p style={{ marginTop: '3pt' }}>{invoice.notes}</p>
          </div>
        )}

        {/* Footer */}
        <div className="pi-footer">
          <span>Authorized purchase order</span>
          <span>{settings?.businessName ?? ''}</span>
        </div>
      </div>
    </div>
  )
}

import { useState, useCallback, useEffect, useRef } from 'react'
import { Search, ShoppingCart, Plus, Minus, Trash2, X, Receipt, Percent, Printer, ScanLine } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, parseAmount, formatAmount, todayISO, fmtDate } from '@tradebook/shared'
import Spinner from '@/components/ui/Spinner'
import Modal from '@/components/ui/Modal'
import BarcodeScanner from '@/components/ui/BarcodeScanner'
import { useLicense, hasFeature } from '@/hooks/useLicense'
import { Button, FilterBar, PageHeader } from '@/components/ui/Design'
import { generateThermalPdf } from '@/utils/pdfExport'
import { printPdfDataUri } from '@/utils/printPdf'

type CartItem = {
  productId:    number
  productName:  string
  sku:          string
  unit:         string
  sellingPrice: number
  quantity:     number
  discount:     number  // paisa per item
  taxRate:      number  // basis points
  stock:        number  // available stock at time of adding
}

export default function POS() {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const { payload: licensePay } = useLicense()

  const { data: settings } = trpc.settings.get.useQuery()

  const [search, setSearch]             = useState('')
  const [cart, setCart]                 = useState<CartItem[]>([])
  const [cashStr, setCash]              = useState('0')
  const [showCheckout, setShowCheckout] = useState(false)
  const [showReceipt, setShowReceipt]   = useState(false)
  const [lastInvoiceNo, setLastInvoiceNo] = useState<string | null>(null)
  const [saleComplete, setSaleComplete]  = useState(false)
  const [scannerOpen, setScannerOpen]    = useState(false)

  // jsPDF 80mm thermal — unified pipeline; no DOM print / thermal-mode class
  const handlePosThermalPrint = async () => {
    const dataUri = generateThermalPdf({
      businessName:    settings?.businessName ?? 'Business',
      businessAddress: settings?.businessAddress ?? undefined,
      businessPhone:   settings?.businessPhone ?? undefined,
      businessTaxId:   settings?.businessTaxId ?? undefined,
      receiptTitle:    'POS RECEIPT',
      invoiceNo:       lastInvoiceNo ?? undefined,
      invoiceDate:     fmtDate(todayISO()),
      items:           cart.map((c) => ({
        name:      c.productName,
        qty:       c.quantity,
        unit:      c.unit,
        unitPrice: c.sellingPrice - c.discount,
        lineTotal: (c.sellingPrice - c.discount) * c.quantity,
      })),
      discountAmount:  cartDiscount,
      taxAmount:       cartTax,
      grandTotal:      cartTotal,
      cashReceived:    cashAmount,
      change:          change > 0 ? change : undefined,
      currencySymbol:  settings?.currencySymbol ?? '₹',
      terms:           settings?.invoiceTerms ?? undefined,
      footer:          'Thank you for your business!',
    }, 'datauristring') as string
    const printer = localStorage.getItem('thermalPrinter') ?? undefined
    const result  = await printPdfDataUri(dataUri, printer)
    if (!result.success) addToast({ type: 'error', title: 'Print failed', message: result.error })
  }

  const handleDone = () => {
    setShowReceipt(false)
    setSaleComplete(false)
    setLastInvoiceNo(null)
    setCart([])
    setCash('0')
    setShowCheckout(false)
  }

  const { data, isLoading } = trpc.products.list.useQuery(
    { page: 1, perPage: 50, search, sortBy: 'name', sortDir: 'asc' },
    { keepPreviousData: true } as never,
  )
  const products = data?.rows ?? []
  const defaultTaxRate = settings?.defaultTaxRate ?? 0

  const createMut = trpc.saleInvoices.create.useMutation({
    onSuccess: (data) => {
      addToast({ type: 'success', title: 'Sale complete' })
      utils.saleInvoices.list.invalidate()
      utils.products.list.invalidate()
      setLastInvoiceNo(data.invoiceNo)
      setSaleComplete(true)
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const addToCart = useCallback((p: typeof products[number]) => {
    if (p.quantity <= 0) {
      return // prevent adding out-of-stock items
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === p.id)
      if (existing) {
        if (existing.quantity >= p.quantity) return prev // prevent exceeding stock
        return prev.map((c) => c.productId === p.id ? { ...c, quantity: c.quantity + 1 } : c)
      }
      return [...prev, {
        productId:    p.id,
        productName:  p.name,
        sku:          p.sku,
        unit:         p.unit,
        sellingPrice: p.sellingPrice,
        quantity:     1,
        discount:     0,
        taxRate:      p.taxRate ?? defaultTaxRate,
        stock:        p.quantity,
      }]
    })
  }, [defaultTaxRate])

  const handleBarcodeScan = useCallback(async (code: string) => {
    setScannerOpen(false)
    try {
      const found = await utils.products.findByBarcode.fetch(code)
      if (!found) {
        addToast({ type: 'error', title: 'Product not found', message: `No product with barcode "${code}"` })
        return
      }
      addToCart(found)
      addToast({ type: 'success', title: 'Added to cart', message: found.name })
    } catch (e) {
      addToast({ type: 'error', title: 'Scan error', message: e instanceof Error ? e.message : String(e) })
    }
  }, [utils, addToCart, addToast])

  const updateQty = (productId: number, delta: number) => {
    setCart((prev) => prev.flatMap((c) => {
      if (c.productId !== productId) return [c]
      const newQty = c.quantity + delta
      if (newQty <= 0) return []
      if (newQty > c.stock) return [c] // prevent exceeding stock
      return [{ ...c, quantity: newQty }]
    }))
  }

  const updateDiscount = (productId: number, discountStr: string) => {
    const discountAmount = parseAmount(discountStr)
    setCart((prev) => prev.map((c) =>
      c.productId === productId ? { ...c, discount: discountAmount } : c
    ))
  }

  const removeFromCart = (productId: number) => {
    setCart((prev) => prev.filter((c) => c.productId !== productId))
  }

  const cartSubtotal = cart.reduce((s, c) => s + c.sellingPrice * c.quantity, 0)
  const cartDiscount = cart.reduce((s, c) => s + c.discount * c.quantity, 0)
  const cartTax      = cart.reduce((s, c) => {
    const taxable = Math.max(0, (c.sellingPrice * c.quantity) - (c.discount * c.quantity))
    return s + Math.round(taxable * c.taxRate / 10000)
  }, 0)
  const cartTotal    = cartSubtotal - cartDiscount + cartTax
  const cashAmount   = parseAmount(cashStr)
  const change       = Math.max(0, cashAmount - cartTotal)

  // F10 steps the sale forward: open checkout → review receipt → confirm.
  // Ref keeps the handler stable while reading fresh state each press.
  const f10Action = useRef(() => {})
  f10Action.current = () => {
    if (saleComplete || cart.length === 0) return
    if (showReceipt)       { handleCheckout(); return }
    if (showCheckout)      { setShowReceipt(true); return }
    setShowCheckout(true)
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'F10') { e.preventDefault(); f10Action.current() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const handleCheckout = () => {
    if (cart.length === 0 || createMut.isPending) return
    createMut.mutate({
      invoiceDate:   todayISO(),
      invoiceType:   'pos',
      discountType:  'fixed',
      discountValue: 0,
      amountPaid:    cashAmount >= cartTotal ? cartTotal : cashAmount,
      cashReceived:  cashAmount,
      items: cart.map((c) => ({
        productId:      c.productId,
        productName:    c.productName,
        sku:            c.sku,
        unit:           c.unit,
        quantity:       c.quantity,
        sellingPrice:   c.sellingPrice,
        discountAmount: c.discount * c.quantity,
        taxRate:        c.taxRate,
      })),
    })
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col gap-4 overflow-hidden">
      <PageHeader
        title="Point of Sale"
        subtitle="Fast billing for barcode, keyboard, and touch workflows"
        actions={<Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button>}
      />
      {/* Left: product grid */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col">
        <div className="pb-3">
          <FilterBar>
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products…"
                className="input w-full pl-9"
              />
            </div>
            <button
              onClick={() => {
                if (hasFeature(licensePay, 'barcode')) setScannerOpen(true)
                else addToast({ type: 'error', title: 'Premium Feature', message: 'Barcode scanning requires a premium license.' })
              }}
              className={`btn-secondary ${!hasFeature(licensePay, 'barcode') ? 'cursor-not-allowed opacity-60' : ''}`}
              title={hasFeature(licensePay, 'barcode') ? 'Scan barcode' : 'Barcode scan requires premium license'}
            >
              <ScanLine size={15} />
            </button>
          </FilterBar>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center flex-1"><Spinner size={32} /></div>
        ) : (
          <div className="overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3 content-start pr-1">
            {products.map((p) => {
              const outOfStock = p.quantity <= 0
              return (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  disabled={outOfStock}
                  className={`card card-pad text-left transition-all group ${outOfStock ? 'opacity-50 cursor-not-allowed' : 'hover:border-accent'}`}
                >
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3" style={{ backgroundColor: 'var(--bg-elevated)' }}>
                    <ShoppingCart size={18} className="text-indigo-400" />
                  </div>
                  <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{p.name}</p>
                  <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>{p.sku}</p>
                  <p className="text-sm font-bold text-indigo-400 mt-1 tabular-nums">{formatCurrency(p.sellingPrice, '₹')}</p>
                  {outOfStock && <p className="text-xs text-red-400 mt-1">Out of stock</p>}
                  {!outOfStock && <p className="text-xs text-slate-500 mt-1">{p.quantity} {p.unit} in stock</p>}
                </button>
              )
            })}
            {products.length === 0 && (
              <div className="col-span-4 flex items-center justify-center h-40 text-slate-500 text-sm">No products found</div>
            )}
          </div>
        )}
      </div>

      {/* Right: cart */}
      <div className="card flex min-h-0 flex-col overflow-hidden">
        <div className="card-header">
          <h3 className="card-title flex items-center gap-2">
            <ShoppingCart size={16} className="text-indigo-400" />
            Cart {cart.length > 0 && <span className="text-xs bg-indigo-600 text-white rounded-full px-1.5 py-0.5">{cart.length}</span>}
          </h3>
          {cart.length > 0 && (
            <button onClick={() => setCart([])} className="text-xs text-slate-400 hover:text-red-400 transition-colors">Clear</button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {cart.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed text-sm" style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}>
              <ShoppingCart size={22} className="mb-2" />
              Cart is empty
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.productId} className="panel p-3">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="text-sm text-white truncate">{item.productName}</p>
                    <p className="text-xs text-slate-400">{formatCurrency(item.sellingPrice, '₹')} each</p>
                  </div>
                  <button onClick={() => removeFromCart(item.productId)} className="text-slate-500 hover:text-red-400 flex-shrink-0 transition-colors">
                    <X size={14} />
                  </button>
                </div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <button onClick={() => updateQty(item.productId, -1)} className="w-6 h-6 rounded bg-slate-700 hover:bg-slate-600 flex items-center justify-center text-white transition-colors"><Minus size={12} /></button>
                    <span className="text-sm font-medium text-white w-6 text-center tabular-nums">{item.quantity}</span>
                    <button onClick={() => updateQty(item.productId, +1)} className="w-6 h-6 rounded bg-slate-700 hover:bg-slate-600 flex items-center justify-center text-white transition-colors"><Plus size={12} /></button>
                  </div>
                  <span className="text-sm font-bold text-white tabular-nums">{formatCurrency((item.sellingPrice - item.discount) * item.quantity, '₹')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Percent size={10} className="text-slate-500 flex-shrink-0" />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Disc. per item"
                    value={item.discount ? formatAmount(item.discount) : ''}
                    onChange={(e) => updateDiscount(item.productId, e.target.value)}
                    className="input text-xs py-1 px-2 w-full"
                  />
                </div>
              </div>
            ))
          )}
        </div>

        {/* Totals + checkout */}
        <div className="p-4 border-t space-y-3" style={{ borderColor: 'var(--border-subtle)' }}>
          {cartDiscount > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Subtotal</span>
              <span className="text-slate-300 tabular-nums">{formatCurrency(cartSubtotal, '₹')}</span>
            </div>
          )}
          {cartDiscount > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Discount</span>
              <span className="text-red-400 tabular-nums">−{formatCurrency(cartDiscount, '₹')}</span>
            </div>
          )}
          {cartTax > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Tax</span>
              <span className="text-slate-300 tabular-nums">{formatCurrency(cartTax, '₹')}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold">
            <span className="text-slate-300">Total</span>
            <span className="text-white tabular-nums">{formatCurrency(cartTotal, '₹')}</span>
          </div>

          {showCheckout ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Cash Received</label>
                <input
                  type="number"
                  value={cashStr}
                  onChange={(e) => setCash(e.target.value)}
                  className="input w-full text-center text-lg font-bold"
                />
              </div>
              {cashAmount > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Change</span>
                  <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(change, '₹')}</span>
                </div>
              )}
              <div className="flex gap-2">
                <button onClick={() => setShowCheckout(false)} className="btn-secondary flex-1">Back</button>
                <button
                  onClick={() => setShowReceipt(true)}
                  disabled={cart.length === 0}
                  className="btn-primary flex-1"
                >
                  Preview & Confirm
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowCheckout(true)}
              disabled={cart.length === 0}
              className="btn-primary w-full py-3"
            >
              Checkout
            </button>
          )}
        </div>
      </div>
      </div>

      {/* Receipt Preview Modal */}
      <Modal open={showReceipt} onClose={() => setShowReceipt(false)} title="Receipt Preview" size="sm">
        <div className="space-y-4">
          <div className="text-center text-xs text-slate-400 mb-2">
            {saleComplete ? (
              <>
                <p className="font-semibold text-emerald-400 text-sm">✓ Sale Complete</p>
                {lastInvoiceNo && <p className="text-slate-400">Receipt: {lastInvoiceNo}</p>}
              </>
            ) : (
              <>
                <p className="font-semibold text-white text-sm">POS Sale</p>
                <p>{todayISO()}</p>
              </>
            )}
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-700">
                <th className="text-left py-1 text-slate-400">Item</th>
                <th className="text-center py-1 text-slate-400">Qty</th>
                <th className="text-right py-1 text-slate-400">Price</th>
                <th className="text-right py-1 text-slate-400">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {cart.map((c) => (
                <tr key={c.productId}>
                  <td className="py-1.5 text-slate-300">{c.productName}</td>
                  <td className="py-1.5 text-center text-slate-300">{c.quantity}</td>
                  <td className="py-1.5 text-right text-slate-300 tabular-nums">{formatCurrency(c.sellingPrice - c.discount, '₹')}</td>
                  <td className="py-1.5 text-right text-white tabular-nums">{formatCurrency((c.sellingPrice - c.discount) * c.quantity, '₹')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-slate-700 pt-2 space-y-1 text-sm">
            {cartDiscount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-400">Discount</span>
                <span className="text-red-400 tabular-nums">−{formatCurrency(cartDiscount, '₹')}</span>
              </div>
            )}
            {cartTax > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-400">Tax</span>
                <span className="text-slate-300 tabular-nums">{formatCurrency(cartTax, '₹')}</span>
              </div>
            )}
            <div className="flex justify-between font-bold">
              <span className="text-slate-300">Total</span>
              <span className="text-white tabular-nums">{formatCurrency(cartTotal, '₹')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Cash</span>
              <span className="text-slate-300 tabular-nums">{formatCurrency(cashAmount, '₹')}</span>
            </div>
            {change > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-400">Change</span>
                <span className="text-emerald-400 tabular-nums">{formatCurrency(change, '₹')}</span>
              </div>
            )}
          </div>
          <div className="flex gap-2 pt-2">
            {saleComplete ? (
              <>
                <button onClick={handlePosThermalPrint} className="flex-1 py-2 text-sm text-slate-300 hover:text-white bg-slate-800 rounded-lg flex items-center justify-center gap-2 transition-colors">
                  <Printer size={14} /> Print Receipt
                </button>
                <button onClick={handleDone} className="flex-1 py-2 text-sm text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg font-semibold transition-colors">
                  Done
                </button>
              </>
            ) : (
              <>
                <button onClick={() => setShowReceipt(false)} className="btn-secondary flex-1">Back</button>
                <button
                  onClick={handleCheckout}
                  disabled={createMut.isPending}
                  className="btn-primary flex-1"
                >
                  {createMut.isPending ? 'Processing…' : 'Confirm Sale'}
                </button>
              </>
            )}
          </div>
        </div>
      </Modal>

      {/* Thermal receipt now generated as an 80mm jsPDF doc — DOM receipt removed */}

      {/* Barcode scanner modal (premium — barcode feature required) */}
      {scannerOpen && (
        <BarcodeScanner
          onScan={handleBarcodeScan}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  )
}

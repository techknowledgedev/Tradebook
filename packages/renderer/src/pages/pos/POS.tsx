import { useState, useCallback } from 'react'
import { Search, ShoppingCart, Plus, Minus, Trash2, X, Receipt, Percent, Printer, ScanLine } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, parseAmount, formatAmount, todayISO } from '@tradebook/shared'
import Spinner from '@/components/ui/Spinner'
import Modal from '@/components/ui/Modal'
import BarcodeScanner from '@/components/ui/BarcodeScanner'
import { useLicense, hasFeature } from '@/hooks/useLicense'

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

  const handlePosThermalPrint = () => {
    const printer = localStorage.getItem('thermalPrinter') ?? undefined
    document.body.classList.add('thermal-mode')
    if (window.api?.printThermal) {
      window.api.printThermal(printer || undefined).then((r) => {
        if (!r.success) addToast({ type: 'error', title: 'Print failed', message: r.error })
        document.body.classList.remove('thermal-mode')
      })
    } else {
      window.addEventListener('afterprint', () => document.body.classList.remove('thermal-mode'), { once: true })
      window.print()
    }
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

  const handleCheckout = () => {
    if (cart.length === 0) return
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
    <div className="flex h-[calc(100vh-4rem)] gap-4 overflow-hidden">
      {/* Left: product grid */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="pb-4">
          <h2 className="text-xl font-bold text-white mb-3">Point of Sale</h2>
          <div className="flex gap-2">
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
              className={`flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border transition-colors ${hasFeature(licensePay, 'barcode') ? 'text-indigo-300 bg-indigo-950/50 border-indigo-700/50 hover:bg-indigo-900/50' : 'text-slate-500 bg-slate-800/50 border-slate-700/50 cursor-not-allowed'}`}
              title={hasFeature(licensePay, 'barcode') ? 'Scan barcode' : 'Barcode scan requires premium license'}
            >
              <ScanLine size={15} />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center flex-1"><Spinner size={32} /></div>
        ) : (
          <div className="overflow-y-auto flex-1 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 content-start pr-1">
            {products.map((p) => {
              const outOfStock = p.quantity <= 0
              return (
                <button
                  key={p.id}
                  onClick={() => addToCart(p)}
                  disabled={outOfStock}
                  className={`bg-slate-900 border border-slate-800 rounded-xl p-4 text-left transition-all group ${outOfStock ? 'opacity-50 cursor-not-allowed' : 'hover:border-indigo-500/50 hover:bg-slate-800'}`}
                >
                  <div className="w-10 h-10 rounded-lg bg-slate-800 group-hover:bg-slate-700 flex items-center justify-center mb-3">
                    <ShoppingCart size={18} className="text-indigo-400" />
                  </div>
                  <p className="text-sm font-medium text-white truncate">{p.name}</p>
                  <p className="text-xs text-slate-500 truncate">{p.sku}</p>
                  <p className="text-sm font-bold text-indigo-400 mt-1 tabular-nums">{formatCurrency(p.sellingPrice, 'Rs.')}</p>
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
      <div className="w-80 flex-shrink-0 flex flex-col bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-white flex items-center gap-2">
            <ShoppingCart size={16} className="text-indigo-400" />
            Cart {cart.length > 0 && <span className="text-xs bg-indigo-600 text-white rounded-full px-1.5 py-0.5">{cart.length}</span>}
          </h3>
          {cart.length > 0 && (
            <button onClick={() => setCart([])} className="text-xs text-slate-400 hover:text-red-400 transition-colors">Clear</button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {cart.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-slate-500 text-sm">Cart is empty</div>
          ) : (
            cart.map((item) => (
              <div key={item.productId} className="bg-slate-800 rounded-lg p-3">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="text-sm text-white truncate">{item.productName}</p>
                    <p className="text-xs text-slate-400">{formatCurrency(item.sellingPrice, 'Rs.')} each</p>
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
                  <span className="text-sm font-bold text-white tabular-nums">{formatCurrency((item.sellingPrice - item.discount) * item.quantity, 'Rs.')}</span>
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
        <div className="p-4 border-t border-slate-800 space-y-3">
          {cartDiscount > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Subtotal</span>
              <span className="text-slate-300 tabular-nums">{formatCurrency(cartSubtotal, 'Rs.')}</span>
            </div>
          )}
          {cartDiscount > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Discount</span>
              <span className="text-red-400 tabular-nums">−{formatCurrency(cartDiscount, 'Rs.')}</span>
            </div>
          )}
          {cartTax > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Tax</span>
              <span className="text-slate-300 tabular-nums">{formatCurrency(cartTax, 'Rs.')}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold">
            <span className="text-slate-300">Total</span>
            <span className="text-white tabular-nums">{formatCurrency(cartTotal, 'Rs.')}</span>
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
                  <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(change, 'Rs.')}</span>
                </div>
              )}
              <div className="flex gap-2">
                <button onClick={() => setShowCheckout(false)} className="flex-1 py-2 text-sm text-slate-400 hover:text-white bg-slate-800 rounded-lg transition-colors">Back</button>
                <button
                  onClick={() => setShowReceipt(true)}
                  disabled={cart.length === 0}
                  className="flex-1 py-2 text-sm text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg font-semibold disabled:opacity-50 transition-colors"
                >
                  Preview & Confirm
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowCheckout(true)}
              disabled={cart.length === 0}
              className="w-full py-3 text-sm text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg font-semibold disabled:opacity-50 transition-colors"
            >
              Checkout
            </button>
          )}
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
                  <td className="py-1.5 text-right text-slate-300 tabular-nums">{formatCurrency(c.sellingPrice - c.discount, 'Rs.')}</td>
                  <td className="py-1.5 text-right text-white tabular-nums">{formatCurrency((c.sellingPrice - c.discount) * c.quantity, 'Rs.')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-slate-700 pt-2 space-y-1 text-sm">
            {cartDiscount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-400">Discount</span>
                <span className="text-red-400 tabular-nums">−{formatCurrency(cartDiscount, 'Rs.')}</span>
              </div>
            )}
            {cartTax > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-400">Tax</span>
                <span className="text-slate-300 tabular-nums">{formatCurrency(cartTax, 'Rs.')}</span>
              </div>
            )}
            <div className="flex justify-between font-bold">
              <span className="text-slate-300">Total</span>
              <span className="text-white tabular-nums">{formatCurrency(cartTotal, 'Rs.')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Cash</span>
              <span className="text-slate-300 tabular-nums">{formatCurrency(cashAmount, 'Rs.')}</span>
            </div>
            {change > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-400">Change</span>
                <span className="text-emerald-400 tabular-nums">{formatCurrency(change, 'Rs.')}</span>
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
                <button onClick={() => setShowReceipt(false)} className="flex-1 py-2 text-sm text-slate-400 hover:text-white bg-slate-800 rounded-lg transition-colors">Back</button>
                <button
                  onClick={handleCheckout}
                  disabled={createMut.isPending}
                  className="flex-1 py-2 text-sm text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg font-semibold disabled:opacity-50 transition-colors"
                >
                  {createMut.isPending ? 'Processing…' : 'Confirm Sale'}
                </button>
              </>
            )}
          </div>
        </div>
      </Modal>

      {/* POS Thermal Receipt (shown only in thermal-mode print) */}
      <div id="pos-thermal-receipt">
        {/* Business header */}
        <p className="th-biz-name">{settings?.businessName ?? 'Business'}</p>
        {settings?.businessAddress && <p className="th-biz-sub">{settings.businessAddress}</p>}
        {settings?.businessPhone && <p className="th-biz-sub">Tel: {settings.businessPhone}</p>}
        {settings?.businessTaxId && <p className="th-biz-sub">GSTIN: {settings.businessTaxId}</p>}
        <hr className="th-divider" />

        <p className="th-title">POS RECEIPT</p>
        <hr className="th-divider" />

        {lastInvoiceNo && <div className="th-meta-row"><span className="th-meta-key">Receipt #</span><span className="th-meta-val">{lastInvoiceNo}</span></div>}
        <div className="th-meta-row"><span className="th-meta-key">Date</span><span className="th-meta-val">{todayISO()}</span></div>
        <hr className="th-divider" />

        <table className="th-table">
          <thead>
            <tr>
              <th style={{ width: '45%' }}>Item</th>
              <th className="th-th-right" style={{ width: '15%' }}>Qty</th>
              <th className="th-th-right" style={{ width: '20%' }}>Rate</th>
              <th className="th-th-right" style={{ width: '20%' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {cart.map((c) => (
              <tr key={c.productId}>
                <td className="th-item-name">{c.productName}</td>
                <td className="th-td-right">{c.quantity}</td>
                <td className="th-td-right">{formatCurrency(c.sellingPrice - c.discount, 'Rs.')}</td>
                <td className="th-td-right">{formatCurrency((c.sellingPrice - c.discount) * c.quantity, 'Rs.')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr className="th-divider" />

        <div className="th-totals">
          {cartDiscount > 0 && (
            <div className="th-total-row"><span>Discount</span><span className="th-total-val">- {formatCurrency(cartDiscount, 'Rs.')}</span></div>
          )}
          {cartTax > 0 && (
            <div className="th-total-row"><span>Tax</span><span className="th-total-val">{formatCurrency(cartTax, 'Rs.')}</span></div>
          )}
          <div className="th-total-row th-grand"><span>GRAND TOTAL</span><span className="th-total-val">{formatCurrency(cartTotal, 'Rs.')}</span></div>
          <div className="th-total-row"><span>Cash Received</span><span className="th-total-val">{formatCurrency(cashAmount, 'Rs.')}</span></div>
          {change > 0 && <div className="th-total-row"><span>Change</span><span className="th-total-val">{formatCurrency(change, 'Rs.')}</span></div>}
        </div>
        <hr className="th-divider" />

        {settings?.invoiceTerms && <p className="th-footer">{settings.invoiceTerms}</p>}
        <p className="th-footer">Thank you for your business!</p>
        <p className="th-footer-sm">Powered by TradeBook</p>
      </div>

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

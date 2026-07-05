import { useState, useCallback, useRef } from 'react'
import { useForm }              from 'react-hook-form'
import { zodResolver }          from '@hookform/resolvers/zod'
import { z }                    from 'zod'
import { Plus, Pencil, Trash2, Package, Upload, Download, RefreshCw, X, FileDown, ScanLine, Tags } from 'lucide-react'
import { trpc }                 from '@/trpc'
import { useUIStore }           from '@/stores/ui.store'
import { formatCurrency, parseAmount, formatAmount } from '@tradebook/shared'
import { downloadCsv }          from '@/utils/csvExport'
import { parseCsv }             from '@/utils/csvParse'
import Modal          from '@/components/ui/Modal'
import ConfirmDialog  from '@/components/ui/ConfirmDialog'
import Pagination     from '@/components/ui/Pagination'
import SearchInput    from '@/components/ui/SearchInput'
import Badge          from '@/components/ui/Badge'
import EmptyState     from '@/components/ui/EmptyState'
import Spinner        from '@/components/ui/Spinner'
import BarcodeScanner from '@/components/ui/BarcodeScanner'
import LabelPrintModal from './LabelPrintModal'
import UpgradePrompt  from '@/components/ui/UpgradePrompt'
import { useLicense, hasFeature } from '@/hooks/useLicense'

// ── Form schema (display values — integers converted on submit) ──────────────
const formSchema = z.object({
  sku:            z.string().min(1, 'SKU required').max(50),
  barcode:        z.string().max(100).optional(),
  name:           z.string().min(1, 'Name required').max(200),
  categoryId:     z.number().int().positive().optional(),
  unit:           z.string().min(1).default('pcs'),
  costPrice:      z.string().min(1, 'Required'),
  sellingPrice:   z.string().min(1, 'Required'),
  wholesalePrice: z.string().default('0'),
  mrp:            z.string().default('0'),
  hsnCode:        z.string().max(20).default(''),
  minStock:       z.string().default('0'),
  location:       z.string().max(100).default(''),
})
type FormData = z.infer<typeof formSchema>

// ── Helpers ──────────────────────────────────────────────────────────────────
const UNITS = ['pcs', 'kg', 'g', 'box', 'litre', 'metre', 'dozen', 'pair']

export default function Products() {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const { payload: licensePay } = useLicense()

  // ── List state ──
  const [page, setPage]     = useState(1)
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState<number | undefined>()

  const { data, isLoading } = trpc.products.list.useQuery(
    { page, perPage: 20, search, sortBy: 'createdAt', sortDir: 'desc' },
  )
  const { data: cats } = trpc.categories.list.useQuery({})

  // ── Modal state ──
  const [modalOpen, setModalOpen]       = useState(false)
  const [editId, setEditId]             = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)

  // ── Label printing state ──
  const [labelModalOpen, setLabelModalOpen] = useState(false)

  // ── Barcode scanner state ──
  const [scannerOpen, setScannerOpen]       = useState(false)
  const [upgradePromptOpen, setUpgradePromptOpen] = useState(false)

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(formSchema),
  })

  // ── Category form state ──
  const [catModalOpen, setCatModalOpen]   = useState(false)
  const [newCatName, setNewCatName]       = useState('')
  const [newCatColor, setNewCatColor]     = useState('#6366f1')

  // ── CSV Import state ──
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importOpen, setImportOpen]     = useState(false)
  const [csvPreview, setCsvPreview]     = useState<Array<Record<string, string>>>([])
  const [csvError, setCsvError]         = useState('')
  const [skuPrefix, setSkuPrefix]       = useState('PRD')

  const bulkImportMut = trpc.products.bulkImport.useMutation({
    onSuccess: (res) => {
      utils.products.list.invalidate()
      setImportOpen(false)
      setCsvPreview([])
      addToast({ type: 'success', title: `Imported ${res.created} product(s)`, message: res.skipped > 0 ? `${res.skipped} skipped (duplicate SKU)` : undefined })
    },
    onError: (e) => addToast({ type: 'error', title: 'Import failed', message: e.message }),
  })

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const parsed = parseCsv(ev.target?.result as string)
        if (parsed.length < 2) { setCsvError('CSV must have a header row and at least one data row'); return }
        const headers = parsed[0]!.map((h) => h.trim().toLowerCase())
        const rows = parsed.slice(1).map((vals) =>
          Object.fromEntries(headers.map((h, i) => [h, vals[i] ?? ''])),
        )
        setCsvError('')
        setCsvPreview(rows)
      } catch {
        setCsvError('Failed to parse CSV file')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleBulkImport = () => {
    if (csvPreview.length === 0) return
    const rows = csvPreview.map((r) => ({
      sku:          r['sku']           || '',
      name:         r['name']          || '',
      unit:         r['unit']          || 'pcs',
      costPrice:    Math.round(parseFloat(r['costprice'] ?? r['cost_price'] ?? '0') * 100) || 0,
      sellingPrice: Math.round(parseFloat(r['sellingprice'] ?? r['selling_price'] ?? r['price'] ?? '0') * 100) || 0,
      barcode:      r['barcode']        || undefined,
      minStock:     parseFloat(r['minstock'] ?? r['min_stock'] ?? '0') || 0,
      location:     r['location']       || '',
      wholesalePrice: Math.round(parseFloat(r['wholesaleprice'] ?? r['wholesale_price'] ?? r['wholesale'] ?? '0') * 100) || 0,
      mrp: Math.round(parseFloat(r['mrp'] ?? '0') * 100) || 0,
    })).filter((r) => r.sku && r.name)
    if (rows.length === 0) { setCsvError('No valid rows found (sku and name are required)'); return }
    bulkImportMut.mutate(rows)
  }

  const handleExportCsv = async () => {
    try {
      // perPage is capped at 500 by the shared schema — page through all results
      const first = await utils.products.list.fetch({ page: 1, perPage: 500, search: '', sortBy: 'name', sortDir: 'asc' })
      const allRows = [...first.rows]
      const total   = first.total
      let page = 2
      while (allRows.length < total) {
        const chunk = await utils.products.list.fetch({ page, perPage: 500, search: '', sortBy: 'name', sortDir: 'asc' })
        allRows.push(...chunk.rows)
        page++
      }
      const allData = { rows: allRows }
      const catMap = new Map((cats ?? []).map((c) => [c.id, c.name]))
      const csvRows = (allData.rows ?? []).map((p) => ({
        sku:            p.sku,
        barcode:        p.barcode ?? '',
        name:           p.name,
        category:       p.categoryId ? (catMap.get(p.categoryId) ?? '') : '',
        unit:           p.unit,
        costPrice:      (p.costPrice / 100).toFixed(2),
        sellingPrice:   (p.sellingPrice / 100).toFixed(2),
        wholesalePrice: ((p.wholesalePrice ?? 0) / 100).toFixed(2),
        mrp:            ((p.mrp ?? 0) / 100).toFixed(2),
        hsnCode:        (p as Record<string, unknown>).hsnCode as string ?? '',
        taxRate:        p.taxRate != null ? (p.taxRate / 100).toFixed(2) : '',
        minStock:       p.minStock,
        location:       p.location ?? '',
        quantity:       p.quantity,
        isActive:       p.isActive ? 'yes' : 'no',
      }))
      downloadCsv(csvRows, `products-export-${new Date().toISOString().slice(0, 10)}.csv`)
      addToast({ type: 'success', title: `Exported ${csvRows.length} products` })
    } catch (err) {
      addToast({ type: 'error', title: 'Export failed', message: err instanceof Error ? err.message : 'Could not export products.' })
    }
  }

  const handleDownloadTemplate = () => {
    const template = [{
      sku: 'PRD-001', barcode: '', name: 'Example Product', unit: 'pcs',
      costPrice: '100.00', sellingPrice: '150.00', wholesalePrice: '130.00',
      mrp: '175.00', hsnCode: '', taxRate: '', minStock: '5', location: 'Shelf A-1',
    }]
    downloadCsv(template, 'products-import-template.csv')
  }

  // ── Mutations ──
  const createMut = trpc.products.create.useMutation({
    onSuccess: () => { utils.products.list.invalidate(); closeModal(); addToast({ type: 'success', title: 'Product created' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const updateMut = trpc.products.update.useMutation({
    onSuccess: () => { utils.products.list.invalidate(); closeModal(); addToast({ type: 'success', title: 'Product updated' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteMut = trpc.products.delete.useMutation({
    onSuccess: () => { utils.products.list.invalidate(); setDeleteTarget(null); addToast({ type: 'success', title: 'Product deleted' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const createCatMut = trpc.categories.create.useMutation({
    onSuccess: () => { utils.categories.list.invalidate(); setCatModalOpen(false); setNewCatName(''); addToast({ type: 'success', title: 'Category created' }) },
  })

  const closeModal = () => { setModalOpen(false); setEditId(null); reset() }

  const openCreate = () => {
    reset({ unit: 'pcs', costPrice: '0.00', sellingPrice: '0.00', wholesalePrice: '0.00', mrp: '0.00', hsnCode: '', minStock: '0' })
    setEditId(null)
    setModalOpen(true)
  }

  const openEdit = (row: NonNullable<typeof data>['rows'][number]) => {
    reset({
      sku:            row.sku,
      barcode:        row.barcode ?? '',
      name:           row.name,
      categoryId:     row.categoryId ?? undefined,
      unit:           row.unit,
      costPrice:      formatAmount(row.costPrice),
      sellingPrice:   formatAmount(row.sellingPrice),
      wholesalePrice: formatAmount(row.wholesalePrice ?? 0),
      mrp:            formatAmount(row.mrp ?? 0),
      hsnCode:        (row as Record<string, unknown>).hsnCode as string ?? '',
      minStock:       String(row.minStock),
      location:       row.location ?? '',
    })
    setEditId(row.id)
    setModalOpen(true)
  }

  const onSubmit = useCallback((data: FormData) => {
    const payload = {
      ...data,
      costPrice:      parseAmount(data.costPrice),
      sellingPrice:   parseAmount(data.sellingPrice),
      wholesalePrice: parseAmount(data.wholesalePrice),
      mrp:            parseAmount(data.mrp),
      minStock:       parseFloat(data.minStock) || 0,
    }
    if (editId) updateMut.mutate({ id: editId, ...payload })
    else        createMut.mutate(payload)
  }, [editId, createMut, updateMut])

  const rows  = data?.rows ?? []
  const total = data?.total ?? 0

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Products</h2>
          <p className="text-sm text-slate-400 mt-0.5">{total} products</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setCatModalOpen(true)}
            className="px-3 py-2 text-sm font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors"
          >
            Categories
          </button>
          <button
            onClick={() => setLabelModalOpen(true)}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors"
            title="Print barcode label sheets for the listed products"
          >
            <Tags size={14} /> Print Labels
          </button>
          <button
            onClick={handleDownloadTemplate}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-300 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors"
            title="Download blank CSV template"
          >
            <FileDown size={14} /> Template
          </button>
          <button
            onClick={() => {
              if (hasFeature(licensePay, 'data-export')) handleExportCsv()
              else addToast({ type: 'error', title: 'Premium Feature', message: 'Data export requires a premium license.' })
            }}
            className={`flex items-center gap-2 px-3 py-2 text-sm font-medium border rounded-lg transition-colors ${
              hasFeature(licensePay, 'data-export')
                ? 'text-slate-300 border-slate-700 hover:bg-slate-800'
                : 'text-slate-500 border-slate-700/50 bg-slate-800/50 cursor-not-allowed'
            }`}
            title={hasFeature(licensePay, 'data-export') ? 'Export products to CSV' : 'Data export requires a premium license'}
          >
            <Download size={14} /> Export CSV
          </button>
          <button
            onClick={() => {
              if (hasFeature(licensePay, 'csv-import')) { setCsvPreview([]); setCsvError(''); setImportOpen(true) }
              else addToast({ type: 'error', title: 'Premium Feature', message: 'CSV import requires a premium license.' })
            }}
            className={`flex items-center gap-2 px-3 py-2 text-sm font-medium border rounded-lg transition-colors ${
              hasFeature(licensePay, 'csv-import')
                ? 'text-slate-300 border-slate-700 hover:bg-slate-800'
                : 'text-slate-500 border-slate-700/50 bg-slate-800/50 cursor-not-allowed'
            }`}
            title={hasFeature(licensePay, 'csv-import') ? 'Import products from CSV' : 'CSV import requires a premium license'}
          >
            <Upload size={14} /> Import CSV
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
          >
            <Plus size={16} /> Add Product
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <SearchInput
          value={search}
          onChange={(v) => { setSearch(v); setPage(1) }}
          placeholder="Search products…"
          className="w-64"
        />
        <select
          value={catFilter ?? ''}
          onChange={(e) => { setCatFilter(e.target.value ? Number(e.target.value) : undefined); setPage(1) }}
          className="text-sm bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Categories</option>
          {(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 border-b border-slate-800">
              <th className="text-left px-4 py-3 font-medium text-slate-400">SKU / Name</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Category</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Cost</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Price</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Wholesale</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">MRP</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Stock</th>
              <th className="text-center px-4 py-3 font-medium text-slate-400">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && (
              <tr><td colSpan={9} className="text-center py-12"><Spinner /></td></tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={9}>
                  <EmptyState
                    icon={Package}
                    title="No products yet"
                    message="Add your first product to get started"
                    action={<button onClick={openCreate} className="text-sm text-indigo-400 hover:text-indigo-300">Add Product</button>}
                  />
                </td>
              </tr>
            )}
            {rows.map((row) => {
              const cat = cats?.find((c) => c.id === row.categoryId)
              return (
                <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                  <td className="px-4 py-3">
                    <p className="font-medium text-white">{row.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{row.sku}</p>
                  </td>
                  <td className="px-4 py-3">
                    {cat ? (
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full" style={{ background: cat.color }} />
                        <span className="text-slate-300 text-xs">{cat.name}</span>
                      </span>
                    ) : <span className="text-slate-600 text-xs">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-300">{formatCurrency(row.costPrice, '₹')}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-white font-medium">{formatCurrency(row.sellingPrice, '₹')}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-400">{row.wholesalePrice ? formatCurrency(row.wholesalePrice, '₹') : '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-400">{row.mrp ? formatCurrency(row.mrp, '₹') : '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <span className={row.quantity <= row.minStock ? 'text-red-400 font-semibold' : 'text-slate-300'}>
                      {row.quantity} {row.unit}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <Badge label={row.isActive ? 'Active' : 'Inactive'} variant={row.isActive ? 'green' : 'gray'} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <button
                        onClick={() => openEdit(row)}
                        className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
                      ><Pencil size={14} /></button>
                      <button
                        onClick={() => setDeleteTarget(row.id)}
                        className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors"
                      ><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {total > 20 && (
        <Pagination page={page} perPage={20} total={total} onPage={setPage} />
      )}

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editId ? 'Edit Product' : 'New Product'}
        size="lg"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">SKU *</label>
              <div className="flex gap-1.5">
                <input {...register('sku')} className="input flex-1" placeholder="e.g. PRD-001" />
                <button
                  type="button"
                  title="Auto-generate SKU"
                  onClick={async () => {
                    const next = await utils.products.nextSku.fetch({ prefix: skuPrefix })
                    reset((v) => ({ ...v, sku: next }))
                  }}
                  className="px-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
              {errors.sku && <p className="text-red-400 text-xs mt-1">{errors.sku.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Barcode</label>
              <div className="flex gap-1.5">
                <input {...register('barcode')} className="input flex-1" placeholder="Optional" />
                <button
                  type="button"
                  title={hasFeature(licensePay, 'barcode') ? 'Scan barcode with camera' : 'Barcode Scanner (Premium)'}
                  onClick={() => {
                    if (hasFeature(licensePay, 'barcode')) setScannerOpen(true)
                    else setUpgradePromptOpen(true)
                  }}
                  className={`px-2 py-2 rounded-lg transition-colors ${
                    hasFeature(licensePay, 'barcode')
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white'
                      : 'bg-slate-800/50 text-slate-600 cursor-default'
                  }`}
                >
                  <ScanLine size={14} />
                </button>
              </div>
              {upgradePromptOpen && (
                <div className="mt-2">
                  <UpgradePrompt featureName="Barcode Scanner" featureId="barcode" variant="inline" />
                </div>
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Product Name *</label>
            <input {...register('name')} className="input w-full" placeholder="Product name" />
            {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Category</label>
              <select {...register('categoryId', { setValueAs: (v) => v ? Number(v) : undefined })} className="input w-full">
                <option value="">No category</option>
                {(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Unit</label>
              <select {...register('unit')} className="input w-full">
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Cost Price (₹) *</label>
              <input {...register('costPrice')} type="number" step="0.01" min="0" className="input w-full" />
              {errors.costPrice && <p className="text-red-400 text-xs mt-1">{errors.costPrice.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Selling Price (₹) *</label>
              <input {...register('sellingPrice')} type="number" step="0.01" min="0" className="input w-full" />
              {errors.sellingPrice && <p className="text-red-400 text-xs mt-1">{errors.sellingPrice.message}</p>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Wholesale Price (₹)</label>
              <input {...register('wholesalePrice')} type="number" step="0.01" min="0" className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">MRP (₹)</label>
              <input {...register('mrp')} type="number" step="0.01" min="0" className="input w-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">HSN Code</label>
              <input {...register('hsnCode')} className="input w-full" placeholder="e.g. 6201" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Min Stock</label>
              <input {...register('minStock')} type="number" step="0.01" min="0" className="input w-full" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Location</label>
            <input {...register('location')} className="input w-full" placeholder="e.g. Shelf A-1" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={closeModal} className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || createMut.isPending || updateMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
            >
              {(isSubmitting || createMut.isPending || updateMut.isPending) && <Spinner size={14} />}
              {editId ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CSV Import Modal */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Bulk Import Products" size="lg">
        <div className="space-y-4">
          <div className="bg-slate-800/50 rounded-lg p-4 text-xs text-slate-400 space-y-1">
            <p className="font-medium text-slate-300">CSV Format (header row required):</p>
            <p className="font-mono">sku, name, costPrice, sellingPrice, wholesalePrice, mrp, unit, minStock, barcode, location</p>
            <p>Prices are in ₹ (e.g. 150.00). Existing SKUs will be skipped.</p>
            <button onClick={handleDownloadTemplate} className="mt-2 flex items-center gap-1.5 text-indigo-400 hover:text-indigo-300 font-medium">
              <FileDown size={12} /> Download blank template
            </button>
          </div>

          <div className="flex items-center gap-3">
            <input ref={fileInputRef} type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
            <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 px-4 py-2 text-sm rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700">
              <Upload size={14} /> Choose CSV File
            </button>
            {csvPreview.length > 0 && (
              <span className="text-sm text-slate-400">{csvPreview.length} rows ready</span>
            )}
            {csvPreview.length > 0 && (
              <button onClick={() => setCsvPreview([])} className="ml-auto p-1.5 text-slate-500 hover:text-slate-300"><X size={14} /></button>
            )}
          </div>

          {csvError && <p className="text-sm text-red-400 bg-red-900/20 rounded-lg px-3 py-2">{csvError}</p>}

          {csvPreview.length > 0 && (
            <div className="rounded-lg border border-slate-800 overflow-auto max-h-60">
              <table className="w-full text-xs">
                <thead className="bg-slate-900 border-b border-slate-800 sticky top-0">
                  <tr>{Object.keys(csvPreview[0]!).map((h) => <th key={h} className="text-left px-3 py-2 text-slate-400 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {csvPreview.slice(0, 10).map((r, i) => (
                    <tr key={i}>{Object.values(r).map((v, j) => <td key={j} className="px-3 py-2 text-slate-300">{v}</td>)}</tr>
                  ))}
                  {csvPreview.length > 10 && <tr><td colSpan={Object.keys(csvPreview[0]!).length} className="px-3 py-2 text-slate-500 text-center">… and {csvPreview.length - 10} more rows</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setImportOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button
              onClick={handleBulkImport}
              disabled={csvPreview.length === 0 || bulkImportMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
            >
              {bulkImportMut.isPending ? <Spinner size={14} /> : <Upload size={14} />}
              Import {csvPreview.length} Row{csvPreview.length !== 1 ? 's' : ''}
            </button>
          </div>
        </div>
      </Modal>

      {/* Category Modal */}
      <Modal open={catModalOpen} onClose={() => setCatModalOpen(false)} title="Manage Categories" size="sm">
        <div className="space-y-4">
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {(cats ?? []).map((c) => (
              <div key={c.id} className="flex items-center gap-2 py-1.5">
                <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: c.color }} />
                <span className="text-sm text-slate-300 flex-1">{c.name}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-800 pt-4">
            <p className="text-xs font-medium text-slate-400 mb-2">New Category</p>
            <div className="flex gap-2 items-center">
              <input type="color" value={newCatColor} onChange={(e) => setNewCatColor(e.target.value)} className="w-8 h-8 rounded cursor-pointer bg-transparent border-0" />
              <input
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Category name"
                className="input flex-1"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (newCatName.trim()) createCatMut.mutate({ name: newCatName.trim(), color: newCatColor }) } }}
              />
              <button
                onClick={() => { if (newCatName.trim()) createCatMut.mutate({ name: newCatName.trim(), color: newCatColor }) }}
                disabled={!newCatName.trim() || createCatMut.isPending}
                className="px-3 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate({ id: deleteTarget })}
        loading={deleteMut.isPending}
        message="This will soft-delete the product. Existing invoices will not be affected."
      />

      {/* Barcode label sheet printing */}
      {labelModalOpen && (
        <LabelPrintModal
          open={labelModalOpen}
          onClose={() => setLabelModalOpen(false)}
          products={rows}
        />
      )}

      {/* Barcode Scanner modal (premium — gated by license) */}
      {scannerOpen && (
        <BarcodeScanner
          onScan={(code) => {
            reset((v) => ({ ...v, barcode: code }))
            setScannerOpen(false)
            setUpgradePromptOpen(false)
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  )
}


import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, X } from 'lucide-react'

interface Command {
  id: string
  label: string
  description?: string
  shortcut?: string
  action: () => void
}

interface Props {
  open: boolean
  onClose: () => void
}

export default function CommandPalette({ open, onClose }: Props) {
  const navigate   = useNavigate()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const commands: Command[] = [
    { id: 'dash',      label: 'Dashboard',          description: 'Home overview',            shortcut: 'G D', action: () => navigate('/') },
    { id: 'sales',     label: 'Sales',               description: 'Sale invoices list',       shortcut: 'G S', action: () => navigate('/sales') },
    { id: 'purchases', label: 'Purchases',           description: 'Purchase invoices list',   shortcut: 'G P', action: () => navigate('/purchases') },
    { id: 'products',  label: 'Products',            description: 'Product catalog',          shortcut: 'G I', action: () => navigate('/products') },
    { id: 'inventory', label: 'Inventory',           description: 'Stock adjustments',                         action: () => navigate('/inventory') },
    { id: 'customers', label: 'Customers',           description: 'Customer ledger',          shortcut: 'G C', action: () => navigate('/customers') },
    { id: 'suppliers', label: 'Suppliers',           description: 'Supplier list',                             action: () => navigate('/suppliers') },
    { id: 'expenses',  label: 'Expenses',            description: 'Expense tracking',                          action: () => navigate('/expenses') },
    { id: 'reports',   label: 'Reports',             description: 'Business reports',         shortcut: 'G R', action: () => navigate('/reports') },
    { id: 'pos',       label: 'Point of Sale',       description: 'Open POS terminal',        shortcut: 'F2',  action: () => navigate('/pos') },
    { id: 'settings',  label: 'Settings',            description: 'App settings',                              action: () => navigate('/settings') },
    { id: 'branches',  label: 'Branches',            description: 'Manage branches',                           action: () => navigate('/settings/branches') },
    { id: 'audit',     label: 'Audit Log',           description: 'System activity',                           action: () => navigate('/settings/audit-log') },
    { id: 'users',     label: 'Users',               description: 'Manage users',                              action: () => navigate('/settings/users') },
    { id: 'newSale',   label: 'New Sale Invoice',    description: 'Create sale invoice',                       action: () => navigate('/sales/new') },
    { id: 'newPurch',  label: 'New Purchase',        description: 'Create purchase invoice',                   action: () => navigate('/purchases/new') },
    { id: 'newProd',   label: 'New Product',         description: 'Add a product',                             action: () => navigate('/products?action=new') },
  ]

  const matches = query.trim()
    ? commands.filter((c) => `${c.label} ${c.description ?? ''}`.toLowerCase().includes(query.toLowerCase()))
    : commands

  const select = useCallback((cmd: Command) => {
    cmd.action()
    onClose()
    setQuery('')
    setIndex(0)
  }, [onClose])

  useEffect(() => {
    setIndex(0)
  }, [query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setIndex(0)
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return }
      if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, matches.length - 1)); return }
      if (e.key === 'ArrowUp')   { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); return }
      if (e.key === 'Enter' && matches[index]) { select(matches[index]!); return }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, matches, index, onClose, select])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-xl mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800">
          <Search className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search commands…"
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none"
          />
          {query && (
            <button onClick={() => setQuery('')} className="text-slate-500 hover:text-slate-300">
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="text-xs text-slate-600 font-mono">esc</kbd>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto py-2">
          {matches.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">No commands found</p>
          ) : (
            matches.map((cmd, i) => (
              <button
                key={cmd.id}
                onClick={() => select(cmd)}
                className={`w-full flex items-center justify-between px-4 py-2.5 text-left transition-colors ${i === index ? 'bg-indigo-600/30 text-white' : 'text-slate-300 hover:bg-slate-800'}`}
              >
                <div>
                  <span className="text-sm font-medium">{cmd.label}</span>
                  {cmd.description && <span className="text-xs text-slate-500 ml-2">{cmd.description}</span>}
                </div>
                {cmd.shortcut && (
                  <kbd className="text-xs text-slate-500 font-mono bg-slate-800 px-2 py-0.5 rounded">{cmd.shortcut}</kbd>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

import { useEffect, useState, useRef } from 'react'
import { useForm }  from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z }        from 'zod'
import {
  DatabaseBackup, Building2, ShieldCheck, Users, Upload, X as XIcon,
  FileText, Settings2, CreditCard, Printer, HelpCircle, Info,
  Mail, ExternalLink, BookOpen, Zap, Package, ShoppingCart,
  BarChart3, Receipt, Keyboard, ChevronDown, ChevronRight as ChevronRightIcon,
  Key,
} from 'lucide-react'
import { trpc }     from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import Spinner from '@/components/ui/Spinner'
import i18n from '@/i18n'
import BranchesPanel  from './Branches'
import UsersPanel     from './Users'
import AuditLogPanel  from './AuditLog'
import BackupPanel    from './Backup'
import LicensePanel   from './License'
import AppLogo from '@/components/ui/AppLogo'

const settingsSchema = z.object({
  businessName:       z.string().max(100).default(''),
  businessAddress:    z.string().max(500).default(''),
  businessPhone:      z.string().max(50).default(''),
  businessEmail:      z.string().max(100).default(''),
  businessTaxId:      z.string().max(50).default(''),
  businessLogoBase64: z.string().optional(),
  // Udyam / MSME registration
  udyamNumber:        z.string().max(50).default(''),
  // Bank details
  bankName:           z.string().max(100).default(''),
  bankAccountNumber:  z.string().max(50).default(''),
  bankIfscCode:       z.string().max(20).default(''),
  bankBranch:         z.string().max(100).default(''),
  // Invoice settings
  currencySymbol:     z.string().max(10).default('₹'),
  currencyCode:       z.string().length(3).default('INR'),
  taxLabel:           z.string().max(20).default('GST'),
  invoicePrefix:      z.string().max(10).default('INV'),
  purchasePrefix:     z.string().max(10).default('PO'),
  invoiceTerms:       z.string().max(500).default(''),
  // Preferences
  lowStockThreshold:  z.number().int().min(0).default(5),
  autoBackupEnabled:  z.boolean().default(false),
  autoBackupInterval: z.number().int().min(1).max(365).default(7),
  theme:              z.enum(['light', 'dark', 'system']).default('dark'),
  language:           z.enum(['en', 'hi', 'ur', 'ar']).default('en'),
})
type SettingsForm = z.infer<typeof settingsSchema>

type Section = 'business' | 'invoicing' | 'preferences' | 'printers' | 'branches' | 'users' | 'audit-log' | 'backup' | 'help' | 'about' | 'license'

const NAV_SETTINGS = [
  { id: 'business'    as Section, icon: Building2,  label: 'Business Profile'  },
  { id: 'invoicing'   as Section, icon: FileText,    label: 'Invoice Settings'  },
  { id: 'preferences' as Section, icon: Settings2,   label: 'Preferences'       },
  { id: 'printers'    as Section, icon: Printer,     label: 'Printers'          },
]

const NAV_MANAGEMENT = [
  { id: 'branches'  as Section, icon: Building2,      label: 'Branches'         },
  { id: 'users'     as Section, icon: Users,          label: 'Users'            },
  { id: 'audit-log' as Section, icon: ShieldCheck,    label: 'Audit Log'        },
  { id: 'backup'    as Section, icon: DatabaseBackup, label: 'Backup & Restore' },
]

const NAV_SUPPORT = [
  { id: 'help'    as Section, icon: HelpCircle, label: 'Help & Guide'  },
  { id: 'about'   as Section, icon: Info,       label: 'About'         },
  { id: 'license' as Section, icon: Key,        label: 'License'       },
]

const FORM_SECTIONS: Section[] = ['business', 'invoicing', 'preferences']

export default function Settings() {
  const addToast       = useUIStore((s) => s.addToast)
  const setTheme       = useUIStore((s) => s.setTheme)
  const currentTheme   = useUIStore((s) => s.theme)
  const [section, setSection]         = useState<Section>('business')
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Printer state (device-specific, stored in localStorage)
  const [printers, setPrinters] = useState<{ name: string; isDefault: boolean }[]>([])
  const [invoicePrinter, setInvoicePrinter] = useState(() => localStorage.getItem('invoicePrinter') ?? '')
  const [thermalPrinter, setThermalPrinter] = useState(() => localStorage.getItem('thermalPrinter') ?? '')

  useEffect(() => {
    if (section === 'printers' && window.api?.getPrinters) {
      window.api.getPrinters().then(setPrinters)
    }
  }, [section])

  const { data, isLoading } = trpc.settings.get.useQuery()
  const updateMut = trpc.settings.update.useMutation({
    onSuccess: () => addToast({ type: 'success', title: 'Settings saved' }),
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting, isDirty, dirtyFields } } = useForm<SettingsForm>({
    resolver: zodResolver(settingsSchema),
    defaultValues: settingsSchema.parse({}),
  })

  const watchedTheme    = watch('theme')
  const watchedLanguage = watch('language')

  // Only apply theme when the user explicitly changes the theme dropdown (not on initial load)
  useEffect(() => {
    if (dirtyFields.theme && watchedTheme) setTheme(watchedTheme)
  }, [watchedTheme, dirtyFields.theme, setTheme])

  useEffect(() => {
    if (watchedLanguage && (watchedLanguage === 'en' || watchedLanguage === 'hi')) {
      i18n.changeLanguage(watchedLanguage)
    }
  }, [watchedLanguage])

  useEffect(() => {
    if (data) {
      reset({
        businessName:       data.businessName       ?? '',
        businessAddress:    data.businessAddress    ?? '',
        businessPhone:      data.businessPhone      ?? '',
        businessEmail:      data.businessEmail      ?? '',
        businessTaxId:      data.businessTaxId      ?? '',
        businessLogoBase64: data.businessLogoBase64 ?? undefined,        udyamNumber:        (data as Record<string, unknown>).udyamNumber as string ?? '',        bankName:           (data as Record<string, unknown>).bankName           as string ?? '',
        bankAccountNumber:  (data as Record<string, unknown>).bankAccountNumber  as string ?? '',
        bankIfscCode:       (data as Record<string, unknown>).bankIfscCode       as string ?? '',
        bankBranch:         (data as Record<string, unknown>).bankBranch         as string ?? '',
        currencySymbol:     data.currencySymbol     ?? '₹',
        currencyCode:       data.currencyCode       ?? 'INR',
        taxLabel:           data.taxLabel           ?? 'GST',
        invoicePrefix:      data.invoicePrefix      ?? 'INV',
        purchasePrefix:     data.purchasePrefix     ?? 'PO',
        invoiceTerms:       data.invoiceTerms       ?? '',
        lowStockThreshold:  data.lowStockThreshold  ?? 5,
        autoBackupEnabled:  data.autoBackupEnabled  ?? false,
        autoBackupInterval: data.autoBackupInterval ?? 7,
        theme:              currentTheme,
        language:           (data.language as 'en'|'hi'|'ur'|'ar')   ?? 'en',
      })
      if (data.businessLogoBase64) setLogoPreview(data.businessLogoBase64)
    }
  }, [data, reset, currentTheme])

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) { addToast({ type: 'error', title: 'Logo too large', message: 'Max 2MB.' }); return }
    const reader = new FileReader()
    reader.onload = (ev) => {
      const base64 = ev.target?.result as string
      setLogoPreview(base64)
      setValue('businessLogoBase64', base64, { shouldDirty: true })
    }
    reader.readAsDataURL(file)
  }

  const removeLogo = () => {
    setLogoPreview(null)
    setValue('businessLogoBase64', '', { shouldDirty: true })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  if (isLoading) return <div className="flex justify-center py-16"><Spinner /></div>

  const isFormSection = FORM_SECTIONS.includes(section)

  return (
    <div className="flex gap-0 h-full min-h-[600px]">
      {/* ── Sidebar ─────────────────────────────────────────────────────── */}
      <aside className="w-56 shrink-0 bg-slate-900 border-r border-slate-800 rounded-l-xl flex flex-col py-3 gap-0.5">
        <p className="px-4 pb-2 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Settings</p>

        {NAV_SETTINGS.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium rounded-lg mx-2 transition-all ${
              section === id
                ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}

        <div className="my-2 mx-4 border-t border-slate-800" />
        <p className="px-4 pb-1 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Management</p>

        {NAV_MANAGEMENT.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium rounded-lg mx-2 transition-all ${
              section === id
                ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}

        <div className="my-2 mx-4 border-t border-slate-800" />
        <p className="px-4 pb-1 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">Support</p>

        {NAV_SUPPORT.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium rounded-lg mx-2 transition-all ${
              section === id
                ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-600/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </aside>

      {/* ── Main panel ──────────────────────────────────────────────────── */}
      <div className="flex-1 bg-slate-900/50 rounded-r-xl overflow-y-auto">

        {/* Management panels (non-form) */}
        {section === 'branches'  && <div className="p-6"><BranchesPanel /></div>}
        {section === 'users'     && <div className="p-6"><UsersPanel /></div>}
        {section === 'audit-log' && <div className="p-6"><AuditLogPanel /></div>}
        {section === 'backup'    && <div className="p-6"><BackupPanel /></div>}

        {/* Help panel */}
        {section === 'help'    && <HelpPanel />}

        {/* About panel */}
        {section === 'about'   && <AboutPanel />}

        {/* License panel */}
        {section === 'license' && <LicensePanel />}

        {/* Printers panel */}
        {section === 'printers' && (
          <div className="p-6 space-y-5 max-w-2xl">
            <SectionHeader title="Printers" subtitle="Select printers for invoice and thermal receipt printing. Printing will use your chosen printer directly without the Windows print dialog." />
            {!window.api?.getPrinters && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-400">
                Printer selection is only available in the desktop app.
              </div>
            )}
            {window.api?.getPrinters && (
              <div className="space-y-4">
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  {/* Invoice printer */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wide">Invoice Printer (A4/A5)</label>
                    <select
                      value={invoicePrinter}
                      onChange={(e) => {
                        setInvoicePrinter(e.target.value)
                        localStorage.setItem('invoicePrinter', e.target.value)
                      }}
                      className="input w-full"
                    >
                      <option value="">— Use system default —</option>
                      {printers.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name}{p.isDefault ? ' (default)' : ''}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-500 mt-1">Used when printing A4/A5 invoices from the Sales detail page.</p>
                  </div>

                  {/* Thermal printer */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-2 uppercase tracking-wide">Thermal Receipt Printer (80mm)</label>
                    <select
                      value={thermalPrinter}
                      onChange={(e) => {
                        setThermalPrinter(e.target.value)
                        localStorage.setItem('thermalPrinter', e.target.value)
                      }}
                      className="input w-full"
                    >
                      <option value="">— Use system default —</option>
                      {printers.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name}{p.isDefault ? ' (default)' : ''}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-slate-500 mt-1">Used for thermal receipts in Sales and POS. Set to your 80mm receipt printer.</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => window.api?.getPrinters?.().then(setPrinters)}
                  className="flex items-center gap-2 px-4 py-2 text-sm text-slate-400 hover:text-white bg-slate-800 rounded-lg transition-colors"
                >
                  <Printer size={14} /> Refresh Printer List
                </button>

                {printers.length > 0 && (
                  <div className="rounded-xl border border-slate-800 overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-900 border-b border-slate-800">
                        <tr>
                          <th className="text-left px-4 py-3 font-medium text-slate-400">Printer Name</th>
                          <th className="text-center px-4 py-3 font-medium text-slate-400">Default</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {printers.map((p) => (
                          <tr key={p.name} className="hover:bg-slate-900/50">
                            <td className="px-4 py-3 text-slate-300">{p.name}</td>
                            <td className="px-4 py-3 text-center">{p.isDefault ? <span className="text-emerald-400 text-xs font-semibold">✓ Default</span> : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Settings form panels */}
        {isFormSection && (
          <form onSubmit={handleSubmit((d) => updateMut.mutate(d as Parameters<typeof updateMut.mutate>[0]))}>
            <div className="p-6 space-y-5 max-w-2xl">

            {/* ── Business Profile ─────────────────────────────────────── */}
            {section === 'business' && (
              <div className="space-y-5">
                <SectionHeader title="Business Profile" subtitle="Your business details appear on invoices and reports." />

                {/* Logo */}
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4">
                  <label className="block text-xs font-semibold text-slate-400 mb-3 uppercase tracking-wide">Business Logo</label>
                  <div className="flex items-start gap-4">
                    <div className="w-20 h-20 rounded-xl border-2 border-dashed border-slate-600 flex items-center justify-center overflow-hidden bg-slate-800">
                      {logoPreview
                        ? <img src={logoPreview} alt="logo" className="w-full h-full object-contain p-1" />
                        : <Upload size={20} className="text-slate-600" />
                      }
                    </div>
                    <div className="flex flex-col gap-2 pt-1">
                      <p className="text-xs text-slate-500">PNG, JPG or WebP · Max 2MB<br/>Displayed on invoices &amp; reports.</p>
                      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={handleLogoChange} />
                      <button type="button" onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 px-3 py-1.5 text-xs bg-slate-700 hover:bg-slate-600 text-slate-300 hover:text-white rounded-lg border border-slate-600 transition-colors w-fit">
                        <Upload size={11} /> Choose file
                      </button>
                      {logoPreview && (
                        <button type="button" onClick={removeLogo} className="flex items-center gap-2 px-3 py-1.5 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 rounded-lg transition-colors w-fit">
                          <XIcon size={11} /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Business info */}
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Business Information</p>
                  <Field label="Business Name *" error={errors.businessName?.message}>
                    <input {...register('businessName')} className="input w-full" placeholder="e.g. Sharma Traders" />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Phone">
                      <input {...register('businessPhone')} className="input w-full" placeholder="+91 98765 43210" />
                    </Field>
                    <Field label="Email">
                      <input {...register('businessEmail')} type="email" className="input w-full" placeholder="info@business.com" />
                    </Field>
                  </div>
                  <Field label="GST / Tax ID">
                    <input {...register('businessTaxId')} className="input w-full" placeholder="e.g. 29ABCDE1234F1Z5" />
                  </Field>
                  <Field label="Udyam / MSME Registration No.">
                    <input {...register('udyamNumber')} className="input w-full" placeholder="e.g. UDYAM-MH-01-0123456" />
                  </Field>
                  <Field label="Address">
                    <textarea {...register('businessAddress')} rows={3} className="input w-full resize-none" placeholder="Street, City, State, PIN" />
                  </Field>
                </div>

                {/* Bank details */}
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <div className="flex items-center gap-2">
                    <CreditCard size={14} className="text-indigo-400" />
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Bank Details</p>
                    <span className="text-[10px] text-slate-500 ml-1">(shown on invoices)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Bank Name">
                      <input {...register('bankName')} className="input w-full" placeholder="e.g. State Bank of India" />
                    </Field>
                    <Field label="Branch">
                      <input {...register('bankBranch')} className="input w-full" placeholder="e.g. Connaught Place" />
                    </Field>
                    <Field label="Account Number">
                      <input {...register('bankAccountNumber')} className="input w-full" placeholder="e.g. 1234567890" />
                    </Field>
                    <Field label="IFSC Code">
                      <input {...register('bankIfscCode')} className="input w-full" placeholder="e.g. SBIN0001234" />
                    </Field>
                  </div>
                </div>
              </div>
            )}

            {/* ── Invoice Settings ──────────────────────────────────────── */}
            {section === 'invoicing' && (
              <div className="space-y-5">
                <SectionHeader title="Invoice Settings" subtitle="Configure currency, tax labels, and invoice numbering." />
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Currency</p>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Currency Symbol">
                      <input {...register('currencySymbol')} className="input w-full" placeholder="₹" />
                    </Field>
                    <Field label="Currency Code (3 chars)">
                      <input {...register('currencyCode')} maxLength={3} className="input w-full" placeholder="INR" />
                      {errors.currencyCode && <p className="text-red-400 text-xs mt-1">{errors.currencyCode.message}</p>}
                    </Field>
                  </div>
                </div>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Numbering &amp; Labels</p>
                  <div className="grid grid-cols-3 gap-4">
                    <Field label="Tax Label">
                      <input {...register('taxLabel')} className="input w-full" placeholder="GST" />
                    </Field>
                    <Field label="Invoice Prefix">
                      <input {...register('invoicePrefix')} className="input w-full" placeholder="INV" />
                    </Field>
                    <Field label="Purchase Prefix">
                      <input {...register('purchasePrefix')} className="input w-full" placeholder="PO" />
                    </Field>
                  </div>
                </div>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Invoice Footer</p>
                  <Field label="Terms &amp; Conditions / Thank You Message">
                    <textarea {...register('invoiceTerms')} rows={4} className="input w-full resize-none" placeholder="Thank you for your business! Goods once sold will not be returned." />
                  </Field>
                </div>
              </div>
            )}

            {/* ── Preferences ───────────────────────────────────────────── */}
            {section === 'preferences' && (
              <div className="space-y-5">
                <SectionHeader title="Preferences" subtitle="Application appearance, language, and automation settings." />
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Appearance &amp; Language</p>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Theme">
                      <select {...register('theme')} className="input w-full">
                        <option value="dark">Dark</option>
                        <option value="light">Light</option>
                        <option value="system">System</option>
                      </select>
                    </Field>
                    <Field label="Language">
                      <select {...register('language')} className="input w-full">
                        <option value="en">English</option>
                        <option value="hi">हिंदी (Hindi)</option>
                        <option value="ur">اردو (Urdu)</option>
                        <option value="ar">العربية (Arabic)</option>
                      </select>
                    </Field>
                  </div>
                </div>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Inventory Alerts</p>
                  <Field label="Low Stock Alert Threshold">
                    <input {...register('lowStockThreshold', { valueAsNumber: true })} type="number" min="0" className="input w-32" />
                  </Field>
                </div>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Automatic Backups</p>
                  <div className="flex items-center gap-3">
                    <input {...register('autoBackupEnabled')} type="checkbox" id="autoBackup" className="w-4 h-4 rounded border-slate-600 accent-indigo-600" />
                    <label htmlFor="autoBackup" className="text-sm text-slate-300">Enable automatic backups</label>
                  </div>
                  <Field label="Backup Interval (days)">
                    <input {...register('autoBackupInterval', { valueAsNumber: true })} type="number" min="1" max="365" className="input w-32" />
                  </Field>
                </div>
              </div>
            )}

            {/* Save bar */}
            <div className="flex gap-3 pt-2 border-t border-slate-800">
              <button type="submit" disabled={isSubmitting || updateMut.isPending || !isDirty} className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
                {(isSubmitting || updateMut.isPending) && <Spinner size={14} />}
                Save Changes
              </button>
              {isDirty && (
                <button type="button" onClick={() => reset()} className="px-4 py-2 text-sm text-slate-400 hover:text-slate-200 transition-colors">
                  Discard
                </button>
              )}
            </div>
          </div>
        </form>
        )}
      </div>
    </div>
  )
}

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h3 className="text-base font-semibold text-white">{title}</h3>
      <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
    </div>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-400 mb-1">{label}</label>
      {children}
      {error && <p className="text-red-400 text-xs mt-1">{error}</p>}
    </div>
  )
}

// ── Help Panel ────────────────────────────────────────────────────────────────
const HELP_TOPICS = [
  {
    icon: Zap,
    title: 'Getting Started',
    color: 'text-amber-400',
    bg: 'bg-amber-500/10 border-amber-500/20',
    items: [
      'Set up your business profile under Settings → Business Profile.',
      'Add your products in the Products section with price, stock and HSN code.',
      'Create customers in the Customers section before making sales.',
      'Use POS for quick counter sales or Sales for detailed invoices.',
    ],
  },
  {
    icon: ShoppingCart,
    title: 'Sales & Invoicing',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10 border-emerald-500/20',
    items: [
      'Go to Sales → New Sale to create a GST Tax Invoice.',
      'Add items by searching product name or SKU.',
      'Apply discount per item or a global discount on the invoice.',
      'Print the invoice (A4/A5) or download as PDF directly from the sale detail page.',
      'Thermal 80mm receipt can be printed via the Receipt button in POS.',
    ],
  },
  {
    icon: Package,
    title: 'Inventory Management',
    color: 'text-blue-400',
    bg: 'bg-blue-500/10 border-blue-500/20',
    items: [
      'Track stock levels in real time — every sale/purchase updates inventory.',
      'Set a low-stock threshold in Preferences to get alerts.',
      'Use Inventory → Adjustments to correct stock counts manually.',
      'View full movement history per product under Inventory Detail.',
    ],
  },
  {
    icon: Receipt,
    title: 'Purchases',
    color: 'text-violet-400',
    bg: 'bg-violet-500/10 border-violet-500/20',
    items: [
      'Record supplier purchases under the Purchases section.',
      'Purchases automatically increase product stock.',
      'Track supplier payments and outstanding dues via the Supplier Ledger.',
    ],
  },
  {
    icon: BarChart3,
    title: 'Reports',
    color: 'text-indigo-400',
    bg: 'bg-indigo-500/10 border-indigo-500/20',
    items: [
      'Sales Summary, Profit & Loss, GST Report available under Reports.',
      'Export any report as a PDF or CSV using the Download buttons.',
      'Filter reports by date range, payment status, and customer.',
    ],
  },
  {
    icon: DatabaseBackup,
    title: 'Backup & Security',
    color: 'text-rose-400',
    bg: 'bg-rose-500/10 border-rose-500/20',
    items: [
      'Back up your data anytime via Settings → Backup & Restore.',
      'Enable automatic backups in Preferences (daily/weekly).',
      'Manage user roles and permissions under Settings → Users.',
      'All actions are logged in Settings → Audit Log.',
    ],
  },
]

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'],   desc: 'Open command palette'    },
  { keys: ['?'],           desc: 'Keyboard shortcuts list'  },
  { keys: ['Ctrl', 'P'],   desc: 'Print current invoice'    },
  { keys: ['Escape'],      desc: 'Close modal / dialog'     },
  { keys: ['Ctrl', 'S'],   desc: 'Save current form'        },
  { keys: ['N'],           desc: 'New item (on list pages)' },
]

function HelpPanel() {
  const [openIdx, setOpenIdx] = useState<number | null>(0)

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <SectionHeader title="Help & Guide" subtitle="Everything you need to get the most out of TradeBook." />

      {/* Quick tips */}
      <div className="space-y-2">
        {HELP_TOPICS.map((topic, i) => {
          const Icon = topic.icon
          const isOpen = openIdx === i
          return (
            <div key={i} className={`rounded-xl border ${topic.bg} overflow-hidden`}>
              <button
                onClick={() => setOpenIdx(isOpen ? null : i)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left"
              >
                <Icon size={16} className={topic.color} />
                <span className="flex-1 text-sm font-semibold text-white">{topic.title}</span>
                {isOpen
                  ? <ChevronDown size={14} className="text-slate-400 flex-shrink-0" />
                  : <ChevronRightIcon size={14} className="text-slate-400 flex-shrink-0" />
                }
              </button>
              {isOpen && (
                <div className="px-4 pb-4">
                  <ul className="space-y-2">
                    {topic.items.map((item, j) => (
                      <li key={j} className="flex items-start gap-2 text-sm text-slate-300">
                        <span className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${topic.color} bg-current`} />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Keyboard shortcuts */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <Keyboard size={14} className="text-slate-400" />
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Keyboard Shortcuts</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {SHORTCUTS.map((s, i) => (
            <div key={i} className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-slate-800/50">
              <span className="text-xs text-slate-300">{s.desc}</span>
              <span className="flex gap-1 ml-2">
                {s.keys.map((k, j) => (
                  <kbd key={j} className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-700 border border-slate-700 rounded text-slate-300">{k}</kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Contact */}
      <div className="bg-indigo-600/10 border border-indigo-600/20 rounded-xl p-4 flex items-center gap-3">
        <Mail size={18} className="text-indigo-400 flex-shrink-0" />
        <div>
          <p className="text-sm font-semibold text-white">Need more help?</p>
          <p className="text-xs text-slate-400 mt-0.5">
            Contact the developer: <a href="mailto:techknowledgedev@gmail.com" className="text-indigo-400 hover:text-indigo-300 underline">techknowledgedev@gmail.com</a>
          </p>
        </div>
      </div>
    </div>
  )
}

// ── About Panel ───────────────────────────────────────────────────────────────
const APP_FEATURES = [
  'GST Tax Invoice (A4/A5) with print & PDF export',
  'Thermal 80mm receipt printing via direct printer',
  'Point-of-Sale (POS) with barcode support',
  'Real-time inventory tracking & low-stock alerts',
  'Customer & Supplier ledger with payment history',
  'Expenses tracking & categorisation',
  'Sales, Profit/Loss, GST and inventory reports',
  'Multi-user with role-based access control',
  'Branch management for multi-location businesses',
  'Automatic & manual database backup/restore',
  'CGST/SGST split, HSN code, Udyam/MSME support',
  'Works offline — standalone desktop app (Electron)',
]

function AboutPanel() {
  const [copied, setCopied] = useState(false)

  const copyEmail = () => {
    navigator.clipboard.writeText('techknowledgedev@gmail.com')
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      {/* App identity */}
      <div className="bg-gradient-to-br from-indigo-900/40 to-slate-900/60 border border-indigo-700/30 rounded-2xl p-6 flex items-center gap-6">
        <div className="flex-shrink-0">
          <AppLogo size={80} />
        </div>
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold text-white">TradeBook</h2>
            <span className="px-2 py-0.5 text-xs font-semibold bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 rounded-full">v3.0</span>
          </div>
          <p className="text-slate-400 text-sm mt-1">Business management, simplified.</p>
          <p className="text-slate-500 text-xs mt-2">Desktop edition · Electron + React · SQLite</p>
        </div>
      </div>

      {/* Description */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-3">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">About</p>
        <p className="text-sm text-slate-300 leading-relaxed">
          TradeBook is a complete offline-first business management solution designed for Indian SMEs and traders.
          It covers invoicing, inventory, purchases, expenses, customer/supplier management and GST-compliant reporting —
          all in a fast, local desktop app that works without internet.
        </p>
      </div>

      {/* Features grid */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-3">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Features</p>
        <div className="grid grid-cols-2 gap-1.5">
          {APP_FEATURES.map((f, i) => (
            <div key={i} className="flex items-start gap-2 text-sm text-slate-300">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-400 flex-shrink-0" />
              {f}
            </div>
          ))}
        </div>
      </div>

      {/* Tech stack */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-3">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Built With</p>
        <div className="flex flex-wrap gap-2">
          {['Electron', 'React 18', 'TypeScript', 'Vite', 'Tailwind CSS', 'tRPC v11', 'Drizzle ORM', 'SQLite (libsql)', 'Turborepo', 'pnpm'].map((t) => (
            <span key={t} className="px-2.5 py-1 text-xs bg-slate-900 border border-slate-700 text-slate-300 rounded-lg">{t}</span>
          ))}
        </div>
      </div>

      {/* Contact */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-3">Developer & Contact</p>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-indigo-700 flex items-center justify-center">
              <span className="text-sm font-bold text-white">D</span>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Devesh</p>
              <p className="text-xs text-slate-400">Developer</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="mailto:techknowledgedev@gmail.com"
              className="flex items-center gap-2 px-3 py-1.5 text-xs bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-600/30 text-indigo-300 rounded-lg transition-colors"
            >
              <Mail size={12} />
              techknowledgedev@gmail.com
            </a>
            <button
              onClick={copyEmail}
              className="px-3 py-1.5 text-xs bg-slate-700 hover:bg-slate-600 text-slate-300 rounded-lg transition-colors"
            >
              {copied ? '✓ Copied' : 'Copy'}
            </button>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center pt-2">
        <p className="text-xs text-slate-400">TradeBook v3.0 · © {new Date().getFullYear()} · All rights reserved</p>
      </div>
    </div>
  )
}

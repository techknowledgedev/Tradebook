import { useEffect, useState, useRef } from 'react'
import { useForm }  from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z }        from 'zod'
import {
  DatabaseBackup, Building2, ShieldCheck, Users, Upload, X as XIcon,
  FileText, Settings2, CreditCard, Printer, HelpCircle, Info,
  Mail, ExternalLink, BookOpen, Zap, Package, ShoppingCart,
  BarChart3, Receipt, Keyboard, ChevronDown, ChevronRight as ChevronRightIcon,
  Key, Lock, MessageSquare, Palette, Cloud,
} from 'lucide-react'
import { trpc }     from '@/trpc'
import { useLicense, hasFeature } from '@/hooks/useLicense'
import { useUIStore } from '@/stores/ui.store'
import Spinner from '@/components/ui/Spinner'
import i18n from '@/i18n'
import BranchesPanel  from './Branches'
import UsersPanel     from './Users'
import AuditLogPanel  from './AuditLog'
import BackupPanel    from './Backup'
import LicensePanel   from './License'
import UpgradePrompt from '@/components/ui/UpgradePrompt'
import AppLogo from '@/components/ui/AppLogo'
import { DEFAULT_INVOICE_LAYOUT, generateInvoicePdf } from '@/utils/pdfExport'
import type { InvoiceLayoutConfig, InvoiceSection, InvoicePdfData, BusinessInfo } from '@/utils/pdfExport'
import { pdfDataUriToImages } from '@/utils/pdfToImages'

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
  // UPI and footer
  upiId:              z.string().max(100).default(''),
  invoiceFooter:      z.string().max(200).default('Thank you for your business!'),
  // Preferences
  lowStockThreshold:  z.number().int().min(0).default(5),
  autoBackupEnabled:  z.boolean().default(false),
  autoBackupInterval: z.number().int().min(1).max(365).default(7),
  theme:              z.enum(['light', 'dark', 'system']).default('light'),
  language:           z.enum(['en', 'hi', 'ur', 'ar']).default('en'),
  // SMS gateway
  smsApiKey:          z.string().max(200).default(''),
  smsSenderId:        z.string().max(20).default(''),
  smsTemplate:        z.string().max(500).default(''),
  // WhatsApp delivery
  whatsappMode:          z.enum(['manual', 'cloud_api']).default('manual'),
  whatsappPhoneNumberId: z.string().max(100).default(''),
  whatsappAccessToken:   z.string().max(500).default(''),
  // Invoice template customisation
  invoiceTemplate:    z.enum(['classic', 'modern', 'minimal', 'compact', 'elegant', 'custom']).default('classic'),
  invoiceAccentColor: z.string().regex(/^#[0-9a-f]{6}$/i).default('#8B7355'),
  invoiceFont:        z.enum(['helvetica', 'courier', 'times']).default('helvetica'),
  invoiceLayout:      z.string().default(''),  // JSON InvoiceLayoutConfig (custom template)
  // Google Drive cloud backup
  googleClientId:     z.string().max(300).default(''),
})
type SettingsForm = z.infer<typeof settingsSchema>

type Section = 'business' | 'invoicing' | 'preferences' | 'printers' | 'sms' | 'whatsapp' | 'templates' | 'cloud-backup' | 'branches' | 'users' | 'audit-log' | 'backup' | 'help' | 'about' | 'license'

const NAV_SETTINGS = [
  { id: 'business'    as Section, icon: Building2,    label: 'Business Profile'  },
  { id: 'invoicing'   as Section, icon: FileText,     label: 'Invoice Settings'  },
  { id: 'preferences' as Section, icon: Settings2,    label: 'Preferences'       },
  { id: 'printers'    as Section, icon: Printer,      label: 'Printers'          },
]

const NAV_PREMIUM: { id: Section; icon: React.ElementType; label: string; featureId: string }[] = [
  { id: 'whatsapp'     as Section, icon: MessageSquare, label: 'WhatsApp',         featureId: 'whatsapp'     },
  { id: 'sms'          as Section, icon: MessageSquare, label: 'SMS Gateway',       featureId: 'sms'          },
  { id: 'templates'    as Section, icon: Palette,       label: 'Invoice Templates', featureId: 'templates'    },
  { id: 'cloud-backup' as Section, icon: Cloud,         label: 'Cloud Backup',      featureId: 'cloud-backup' },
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

const FORM_SECTIONS: Section[] = ['business', 'invoicing', 'preferences', 'whatsapp', 'sms', 'templates', 'cloud-backup']

export default function Settings() {
  const addToast       = useUIStore((s) => s.addToast)
  const setTheme       = useUIStore((s) => s.setTheme)
  const currentTheme   = useUIStore((s) => s.theme)
  const { payload: licensePay } = useLicense()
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
    if (watchedLanguage && ['en', 'hi', 'ur', 'ar'].includes(watchedLanguage)) {
      i18n.changeLanguage(watchedLanguage)
      document.documentElement.dir = watchedLanguage === 'ur' || watchedLanguage === 'ar' ? 'rtl' : 'ltr'
      document.documentElement.lang = watchedLanguage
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
        businessLogoBase64: data.businessLogoBase64 ?? undefined,
        udyamNumber:        (data as Record<string, unknown>).udyamNumber as string ?? '',
        smsApiKey:          (data as Record<string, unknown>).smsApiKey          as string ?? '',
        smsSenderId:        (data as Record<string, unknown>).smsSenderId        as string ?? '',
        smsTemplate:        (data as Record<string, unknown>).smsTemplate        as string ?? '',
        whatsappMode:          ((data as Record<string, unknown>).whatsappMode as 'manual' | 'cloud_api' | undefined) ?? 'manual',
        whatsappPhoneNumberId: (data as Record<string, unknown>).whatsappPhoneNumberId as string ?? '',
        whatsappAccessToken:   (data as Record<string, unknown>).whatsappAccessToken   as string ?? '',
        invoiceTemplate:    ((data as Record<string, unknown>).invoiceTemplate   as SettingsForm['invoiceTemplate'] | undefined) ?? 'classic',
        invoiceAccentColor: ((data as Record<string, unknown>).invoiceAccentColor as string | undefined) ?? '#8B7355',
        invoiceFont:        ((data as Record<string, unknown>).invoiceFont        as 'helvetica' | 'courier' | 'times' | undefined) ?? 'helvetica',
        invoiceLayout:      ((data as Record<string, unknown>).invoiceLayout      as string | undefined) ?? '',
        googleClientId:     ((data as Record<string, unknown>).googleClientId     as string | undefined) ?? '',
        bankName:           (data as Record<string, unknown>).bankName           as string ?? '',
        bankAccountNumber:  (data as Record<string, unknown>).bankAccountNumber  as string ?? '',
        bankIfscCode:       (data as Record<string, unknown>).bankIfscCode       as string ?? '',
        bankBranch:         (data as Record<string, unknown>).bankBranch         as string ?? '',
        currencySymbol:     data.currencySymbol     ?? '₹',
        currencyCode:       data.currencyCode       ?? 'INR',
        taxLabel:           data.taxLabel           ?? 'GST',
        invoicePrefix:      data.invoicePrefix      ?? 'INV',
        purchasePrefix:     data.purchasePrefix     ?? 'PO',
        invoiceTerms:       data.invoiceTerms       ?? '',
        upiId:              (data as Record<string, unknown>).upiId          as string ?? '',
        invoiceFooter:      (data as Record<string, unknown>).invoiceFooter  as string ?? 'Thank you for your business!',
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
    <div className="flex min-h-[600px] rounded-xl border overflow-hidden" style={{ maxHeight: 'calc(100vh - 5rem)', borderColor: 'var(--border-color)', boxShadow: 'var(--shadow-md)' }}>
      {/* ── Sidebar ─────────────────────────────────────────────────────── */}
      <aside className="w-56 shrink-0 flex flex-col py-2 gap-0.5 overflow-y-auto min-h-0 border-r" style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}>
        <p className="px-4 pt-2 pb-1.5 text-[10px] font-semibold tracking-widest uppercase" style={{ color: 'var(--category-text)' }}>Settings</p>

        {NAV_SETTINGS.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className="flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg mx-2 transition-all relative"
            style={{
              backgroundColor: section === id ? 'var(--nav-active-bg)' : undefined,
              color: section === id ? 'var(--nav-active-text)' : 'var(--nav-text)',
            }}
            onMouseEnter={(e) => {
              if (section !== id) e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)'
            }}
            onMouseLeave={(e) => {
              if (section !== id) e.currentTarget.style.backgroundColor = ''
            }}
          >
            {section === id && (
              <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            )}
            <Icon size={14} style={{ flexShrink: 0 }} />
            {label}
          </button>
        ))}

        <div className="my-1.5 mx-3 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
        <p className="px-4 pb-1.5 text-[10px] font-semibold tracking-widest uppercase flex items-center gap-1.5" style={{ color: 'var(--category-text)' }}>
          <Zap size={9} style={{ color: '#f59e0b' }} /> Premium
        </p>
        {NAV_PREMIUM.map(({ id, icon: Icon, label, featureId }) => {
          const isFeatureLicensed = hasFeature(licensePay, featureId)
          return (
            <button
              key={id}
              onClick={() => setSection(id)}
              className="flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg mx-2 transition-all relative"
              style={{
                backgroundColor: section === id ? 'var(--nav-active-bg)' : undefined,
                color: section === id ? 'var(--nav-active-text)' : 'var(--nav-text)',
              }}
              onMouseEnter={(e) => {
                if (section !== id) e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)'
              }}
              onMouseLeave={(e) => {
                if (section !== id) e.currentTarget.style.backgroundColor = ''
              }}
            >
              {section === id && (
                <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
              )}
              <Icon size={14} style={{ flexShrink: 0 }} />
              <span className="flex-1 text-left truncate">{label}</span>
              {!isFeatureLicensed && <Lock size={10} style={{ color: '#f59e0b', flexShrink: 0 }} />}
            </button>
          )
        })}

        <div className="my-1.5 mx-3 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
        <p className="px-4 pb-1.5 text-[10px] font-semibold tracking-widest uppercase" style={{ color: 'var(--category-text)' }}>Management</p>

        {NAV_MANAGEMENT.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className="flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg mx-2 transition-all relative"
            style={{
              backgroundColor: section === id ? 'var(--nav-active-bg)' : undefined,
              color: section === id ? 'var(--nav-active-text)' : 'var(--nav-text)',
            }}
            onMouseEnter={(e) => {
              if (section !== id) e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)'
            }}
            onMouseLeave={(e) => {
              if (section !== id) e.currentTarget.style.backgroundColor = ''
            }}
          >
            {section === id && (
              <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            )}
            <Icon size={14} style={{ flexShrink: 0 }} />
            {label}
          </button>
        ))}

        <div className="my-1.5 mx-3 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
        <p className="px-4 pb-1.5 text-[10px] font-semibold tracking-widest uppercase" style={{ color: 'var(--category-text)' }}>Support</p>

        {NAV_SUPPORT.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => setSection(id)}
            className="flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg mx-2 transition-all relative"
            style={{
              backgroundColor: section === id ? 'var(--nav-active-bg)' : undefined,
              color: section === id ? 'var(--nav-active-text)' : 'var(--nav-text)',
            }}
            onMouseEnter={(e) => {
              if (section !== id) e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)'
            }}
            onMouseLeave={(e) => {
              if (section !== id) e.currentTarget.style.backgroundColor = ''
            }}
          >
            {section === id && (
              <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            )}
            <Icon size={14} style={{ flexShrink: 0 }} />
            {label}
          </button>
        ))}
      </aside>

      {/* ── Main panel ──────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto" style={{ backgroundColor: 'var(--bg-surface)' }}>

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
                  <Field label="Invoice Footer Line (printed at bottom of invoice)">
                    <input {...register('invoiceFooter')} className="input w-full" placeholder="Thank you for your business!" />
                  </Field>
                </div>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">UPI Payment QR Code</p>
                  <Field label="UPI ID (auto-generates QR code on invoice)">
                    <input {...register('upiId')} className="input w-full" placeholder="e.g. yourname@paytm or 9876543210@upi" />
                    <p className="text-xs text-slate-500 mt-1">Leave blank to hide QR code on invoice.</p>
                  </Field>
                </div>
              </div>
            )}

            {/* ── WhatsApp Delivery ────────────────────────────────────── */}
            {section === 'whatsapp' && (
              <div className="space-y-5">
                <SectionHeader title="WhatsApp" subtitle="Send quotation and invoice PDFs manually or through WhatsApp Business Cloud API." />
                {!hasFeature(licensePay, 'whatsapp') ? (
                  <PremiumGatePanel featureName="WhatsApp Invoice Sharing" featureId="whatsapp" price="₹999" onActivate={() => setSection('license')} />
                ) : (<>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Delivery Mode</p>
                  <Field label="Mode">
                    <select {...register('whatsappMode')} className="input w-full">
                      <option value="manual">Manual - open WhatsApp chat</option>
                      <option value="cloud_api">API - send PDF automatically</option>
                    </select>
                  </Field>
                  <div className="rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs text-slate-400">
                    Manual mode needs no API key and opens WhatsApp with a ready message. The user must attach the PDF manually. API mode can send the PDF automatically after you add valid WhatsApp Business Cloud API credentials.
                  </div>
                </div>
                {watch('whatsappMode') === 'cloud_api' && (
                  <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">WhatsApp Business Cloud API</p>
                    <Field label="Phone Number ID">
                      <input {...register('whatsappPhoneNumberId')} className="input w-full font-mono text-sm" placeholder="Meta WhatsApp Phone Number ID" />
                    </Field>
                    <Field label="Access Token">
                      <input {...register('whatsappAccessToken')} type="password" autoComplete="off" className="input w-full font-mono text-sm" placeholder="Permanent or long-lived access token" />
                    </Field>
                    <div className="text-xs text-slate-500 space-y-1">
                      <p>Customer numbers must include country code, for example 919876543210.</p>
                      <p>Meta may require an approved business account, opted-in customers, and a valid messaging window or approved template.</p>
                    </div>
                  </div>
                )}
                </>)}
              </div>
            )}

            {/* ── SMS Gateway ──────────────────────────────────────────── */}
            {section === 'sms' && (
              <div className="space-y-5">
                <SectionHeader title="SMS Gateway" subtitle="Configure Fast2SMS to send payment reminders directly from TradeBook." />
                {!hasFeature(licensePay, 'sms') ? (
                  <PremiumGatePanel featureName="SMS Reminders" featureId="sms" price="₹499" onActivate={() => setSection('license')} />
                ) : (<>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Fast2SMS Credentials</p>
                  <Field label="API Key (Fast2SMS Dev Auth Key)">
                    <input {...register('smsApiKey')} type="password" autoComplete="off" className="input w-full font-mono text-sm" placeholder="Paste your Fast2SMS authorization key" />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Sender ID">
                      <input {...register('smsSenderId')} className="input w-full" placeholder="TRDBOK" maxLength={6} />
                    </Field>
                    <div className="text-xs text-slate-500 pt-5">DLT-registered 6-char sender ID</div>
                  </div>
                  <Field label="Message Template">
                    <textarea {...register('smsTemplate')} rows={3} className="input w-full resize-none text-sm font-mono" placeholder="Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}." />
                    <p className="text-[11px] text-slate-500 mt-1">Placeholders: {'{{name}}'}, {'{{invoice}}'}, {'{{amount}}'}, {'{{status}}'}, {'{{balance}}'}</p>
                  </Field>
                </div>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 text-xs text-slate-400 space-y-1">
                  <p className="font-semibold text-slate-300">How to get your Fast2SMS API key:</p>
                  <ol className="list-decimal list-inside space-y-1 text-slate-500">
                    <li>Sign up at fast2sms.com</li>
                    <li>Go to Dev API → API Documentation</li>
                    <li>Copy your authorization key</li>
                    <li>Register a DLT template with your telecom provider</li>
                    <li>Enter the key and sender ID above, then Save Changes</li>
                  </ol>
                </div>
                </>)}
              </div>
            )}

            {/* ── Invoice Templates ──────────────────────────────────────── */}
            {section === 'templates' && (
              <div className="space-y-5">
                <SectionHeader title="Invoice Templates" subtitle="Choose the look and feel of your printed and PDF invoices." />
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Template Style</p>
                  <div className="grid grid-cols-3 gap-3">
                    {([
                      { id: 'classic', label: 'Classic', desc: 'Warm brown borders, traditional layout', preview: 'bg-amber-900/20 border-amber-700' },
                      { id: 'modern',  label: 'Modern',  desc: 'Blue accent, clean professional style',  preview: 'bg-blue-900/20 border-blue-700' },
                      { id: 'minimal', label: 'Minimal', desc: 'Grey lines, distraction-free layout',    preview: 'bg-slate-800 border-slate-600' },
                      { id: 'compact', label: 'Compact', desc: 'Dense retail bill — no HSN or bank block', preview: 'bg-slate-700/40 border-slate-500' },
                      { id: 'elegant', label: 'Elegant', desc: 'Purple accent, logo on the right',       preview: 'bg-purple-900/20 border-purple-700' },
                      { id: 'custom',  label: 'Custom',  desc: 'Pick components and their positions',    preview: 'bg-indigo-900/20 border-indigo-600 border-dashed' },
                    ] as const).map((t) => (
                      <label key={t.id} className={`relative cursor-pointer rounded-xl border-2 p-4 transition-all ${watch('invoiceTemplate') === t.id ? 'border-indigo-500 bg-indigo-900/20' : 'border-slate-700 hover:border-slate-600'}`}>
                        <input {...register('invoiceTemplate')} type="radio" value={t.id} className="sr-only" />
                        <div className={`h-20 rounded-lg border-2 ${t.preview} mb-3 flex flex-col gap-1.5 p-2`}>
                          <div className="h-2 w-1/2 rounded bg-current opacity-40" />
                          <div className="h-1 w-3/4 rounded bg-current opacity-20" />
                          <div className="h-1 w-2/3 rounded bg-current opacity-20" />
                          <div className="mt-auto h-1.5 w-full rounded bg-current opacity-30" />
                        </div>
                        <p className="text-sm font-semibold text-white">{t.label}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{t.desc}</p>
                        {watch('invoiceTemplate') === t.id && (
                          <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-indigo-500 flex items-center justify-center">
                            <svg className="w-2.5 h-2.5 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                          </div>
                        )}
                      </label>
                    ))}
                  </div>
                </div>
                {watch('invoiceTemplate') === 'custom' && (
                  <InvoiceLayoutBuilder
                    value={watch('invoiceLayout')}
                    onChange={(json) => setValue('invoiceLayout', json, { shouldDirty: true })}
                  />
                )}
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Accent Color &amp; Font</p>
                  <div className="grid grid-cols-2 gap-4">
                    <Field label="Accent Color">
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          className="w-10 h-10 rounded cursor-pointer border border-slate-700 bg-transparent"
                          value={/^#[0-9a-f]{6}$/i.test(watch('invoiceAccentColor') || '') ? watch('invoiceAccentColor') : '#8B7355'}
                          onChange={(e) => setValue('invoiceAccentColor', e.target.value, { shouldDirty: true, shouldValidate: true })}
                        />
                        <input
                          type="text"
                          className="input flex-1 font-mono text-sm"
                          placeholder="#8B7355"
                          maxLength={7}
                          value={watch('invoiceAccentColor') ?? ''}
                          onChange={(e) => setValue('invoiceAccentColor', e.target.value, { shouldDirty: true, shouldValidate: true })}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">Used for borders and header strips (Classic template)</p>
                    </Field>
                    <Field label="Font Family">
                      <select {...register('invoiceFont')} className="input w-full">
                        <option value="helvetica">Helvetica (Sans-serif) — Default</option>
                        <option value="times">Times (Serif)</option>
                        <option value="courier">Courier (Monospace)</option>
                      </select>
                    </Field>
                  </div>
                </div>
                <InvoicePreviewPane
                  business={{
                    name:               watch('businessName') || 'My Business',
                    address:            watch('businessAddress'),
                    phone:              watch('businessPhone'),
                    email:              watch('businessEmail'),
                    taxId:              watch('businessTaxId'),
                    udyamNumber:        watch('udyamNumber'),
                    currencySymbol:     watch('currencySymbol') || '₹',
                    invoiceTerms:       watch('invoiceTerms'),
                    invoiceFooter:      watch('invoiceFooter'),
                    upiId:              watch('upiId'),
                    logo:               logoPreview ?? undefined,
                    bankName:           watch('bankName'),
                    bankAccountNumber:  watch('bankAccountNumber'),
                    bankIfscCode:       watch('bankIfscCode'),
                    bankBranch:         watch('bankBranch'),
                    invoiceTemplate:    watch('invoiceTemplate'),
                    invoiceAccentColor: /^#[0-9a-f]{6}$/i.test(watch('invoiceAccentColor')) ? watch('invoiceAccentColor') : undefined,
                    invoiceFont:        watch('invoiceFont'),
                    invoiceLayout:      watch('invoiceLayout'),
                  }}
                />
              </div>
            )}

            {/* ── Cloud Backup ───────────────────────────────────────────── */}
            {section === 'cloud-backup' && (
              <div className="space-y-5">
                <SectionHeader title="Cloud Backup (Google Drive)" subtitle="Automatically back up your database to Google Drive. Requires your own Google Cloud OAuth client." />
                {!hasFeature(licensePay, 'cloud-backup') ? (
                  <PremiumGatePanel featureName="Cloud Backup" featureId="cloud-backup" price="₹799" onActivate={() => setSection('license')} />
                ) : (<>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-4">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Google OAuth Client</p>
                  <Field label="Google Client ID">
                    <input {...register('googleClientId')} className="input w-full font-mono text-sm" placeholder="123456789-abc.apps.googleusercontent.com" />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Create an OAuth 2.0 Client ID in{' '}
                      <a href="#" onClick={(e) => { e.preventDefault(); window.api?.shareWhatsApp('', '') }} className="text-indigo-400 hover:underline">Google Cloud Console</a>{' '}
                      → APIs &amp; Services → Credentials → Create Credentials → OAuth client ID → Desktop app.
                      Add <code className="font-mono bg-slate-700 px-1 rounded">http://127.0.0.1</code> to authorized redirect URIs.
                    </p>
                  </Field>
                </div>
                <p className="text-xs text-slate-500">Save your Client ID above before connecting. The refresh token is encrypted and stored locally — never sent to TradeBook servers.</p>
                </>)}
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

function PremiumGatePanel({ featureName, featureId, price, onActivate }: {
  featureName: string; featureId: string; price: string; onActivate: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-10 px-6 rounded-xl border border-amber-500/40 bg-amber-500/10 text-center">
      <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
        <Lock size={22} className="text-amber-400" />
      </div>
      <div className="space-y-1">
        <p className="font-semibold text-white">{featureName}</p>
        <p className="text-sm text-slate-400">This feature requires a premium license ({price} one-time, no subscription).</p>
      </div>
      <button
        type="button"
        onClick={onActivate}
        className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-amber-400 border border-amber-500/40 rounded-lg hover:bg-amber-500/20 transition-colors"
      >
        <Key size={14} /> Activate License
      </button>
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
      'Activate the quotation license before using customer estimates and stock reservation.',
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
      'Sales Summary, Profit & Loss, GST Report, and Advanced Analytics are available under Reports.',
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
  {
    icon: Zap,
    title: 'Premium Features & License',
    color: 'text-amber-400',
    bg: 'bg-amber-500/10 border-amber-500/20',
    items: [
      'Go to Settings → License to activate a premium license key.',
      'Premium features are grouped under the ⚡ Premium section in Settings.',
      'SMS Reminders: Configure Fast2SMS under Settings → Premium → SMS Gateway.',
      'Invoice Templates: Customise invoice layout, colours, and font under Premium → Invoice Templates.',
      'Cloud Backup: Connect your own Google Drive for encrypted backups under Premium → Cloud Backup.',
      'Multi-currency: Select a foreign currency when creating a sale or purchase invoice.',
      'Quotation Module: Create estimates, reserve stock on accepted quotes, share PDFs, and convert them to invoices.',
      'WhatsApp Sharing: Add your own WhatsApp Business Cloud API credentials to send invoice and quotation PDFs.',
      'Analytics: Unlock the Reports → Analytics tab with charts and KPIs.',
      'GST Filing: GSTR exports and filing tables require the gst-filing license.',
      'A feature lock icon (🔒) on a sidebar item means the feature is not yet activated.',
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
  'Customer and invoice activity timelines',
  'Premium quotation module with stock reservation',
  'Expenses tracking & categorisation',
  'Sales, Profit/Loss, GST, accounting and analytics reports',
  'Multi-user with role-based access control',
  'Branch management for multi-location businesses',
  'Automatic & manual database backup/restore',
  'CGST/SGST/IGST split, HSN code, Udyam/MSME support',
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

// ── Custom Invoice Layout Builder ─────────────────────────────────────────────
// Lets the user toggle each invoice component and reorder the post-table
// sections. Serialises to JSON stored in settings.invoiceLayout.

const SECTION_LABELS: Record<InvoiceSection, string> = {
  taxBreakup: 'HSN / GST Tax Breakup table',
  bank:       'Bank Details & Signatory box',
  terms:      'Terms & Conditions',
}

const LAYOUT_TOGGLES: { key: keyof InvoiceLayoutConfig; label: string; hint?: string }[] = [
  { key: 'showUpiQr',          label: 'UPI "Scan to Pay" QR code',   hint: 'Sale invoices only' },
  { key: 'showHsnColumn',      label: 'HSN column in items table' },
  { key: 'showDiscountColumn', label: 'Discount column in items table' },
  { key: 'showTaxColumn',      label: 'Tax % column in items table' },
  { key: 'showAmountInWords',  label: 'Amount in words' },
  { key: 'showTaxBreakup',     label: 'HSN / GST tax breakup table' },
  { key: 'showBankDetails',    label: 'Bank details' },
  { key: 'showSignatory',      label: 'Authorised signatory block' },
  { key: 'showTerms',          label: 'Terms & conditions box' },
  { key: 'showFooter',         label: 'Footer message line' },
]

function parseLayout(json: string): InvoiceLayoutConfig {
  if (json) {
    try {
      const parsed = JSON.parse(json) as Partial<InvoiceLayoutConfig>
      if (parsed && typeof parsed === 'object') return { ...DEFAULT_INVOICE_LAYOUT, ...parsed }
    } catch { /* fall through to defaults */ }
  }
  return { ...DEFAULT_INVOICE_LAYOUT }
}

function InvoiceLayoutBuilder({ value, onChange }: { value: string; onChange: (json: string) => void }) {
  const layout = parseLayout(value)

  const update = (patch: Partial<InvoiceLayoutConfig>) => {
    onChange(JSON.stringify({ ...layout, ...patch }))
  }

  const moveSection = (index: number, dir: -1 | 1) => {
    const order = [...layout.sectionOrder]
    const target = index + dir
    if (target < 0 || target >= order.length) return
    const a = order[index]!, b = order[target]!
    order[index] = b; order[target] = a
    update({ sectionOrder: order })
  }

  return (
    <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-5">
      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Custom Layout</p>

      {/* Header options */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs text-slate-400 mb-1.5">Logo position</p>
          <select
            className="input w-full"
            value={layout.logoPosition}
            onChange={(e) => update({ logoPosition: e.target.value as InvoiceLayoutConfig['logoPosition'] })}
          >
            <option value="left">Left (QR on right)</option>
            <option value="right">Right (QR on left)</option>
            <option value="none">Hidden</option>
          </select>
        </div>
        <div>
          <p className="text-xs text-slate-400 mb-1.5">Title text (blank = default)</p>
          <input
            className="input w-full"
            value={layout.titleText}
            maxLength={40}
            placeholder="TAX INVOICE"
            onChange={(e) => update({ titleText: e.target.value })}
          />
        </div>
      </div>

      {/* Component toggles */}
      <div>
        <p className="text-xs text-slate-400 mb-2">Components</p>
        <div className="grid grid-cols-2 gap-x-6 gap-y-2">
          {LAYOUT_TOGGLES.map(({ key, label, hint }) => (
            <label key={key} className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                className="rounded border-slate-600 bg-slate-700 text-indigo-500 focus:ring-indigo-500"
                checked={Boolean(layout[key])}
                onChange={(e) => update({ [key]: e.target.checked } as Partial<InvoiceLayoutConfig>)}
              />
              <span>{label}{hint && <span className="text-[11px] text-slate-500 ml-1">({hint})</span>}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Section ordering */}
      <div>
        <p className="text-xs text-slate-400 mb-2">Section order (below the items table)</p>
        <div className="space-y-1.5">
          {layout.sectionOrder.map((section, i) => (
            <div key={section} className="flex items-center justify-between bg-slate-700/40 border border-slate-600/40 rounded-lg px-3 py-1.5">
              <span className="text-sm text-slate-300">{i + 1}. {SECTION_LABELS[section]}</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => moveSection(i, -1)}
                  className="px-2 py-0.5 text-xs rounded bg-slate-600 hover:bg-slate-500 disabled:opacity-30 text-white"
                  aria-label={`Move ${SECTION_LABELS[section]} up`}
                >↑</button>
                <button
                  type="button"
                  disabled={i === layout.sectionOrder.length - 1}
                  onClick={() => moveSection(i, 1)}
                  className="px-2 py-0.5 text-xs rounded bg-slate-600 hover:bg-slate-500 disabled:opacity-30 text-white"
                  aria-label={`Move ${SECTION_LABELS[section]} down`}
                >↓</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => onChange('')}
        className="text-xs text-slate-400 hover:text-slate-200 underline"
      >
        Reset to default layout
      </button>
    </div>
  )
}

// ── Live Invoice Preview ──────────────────────────────────────────────────────
// Renders a sample invoice through the real PDF generator whenever template,
// colour, font, or layout settings change (debounced), so users see exactly
// what will print before saving.

const SAMPLE_PREVIEW_INVOICE: InvoicePdfData = {
  type:           'sale',
  invoiceNo:      'INV-00042',
  invoiceDate:    new Date().toISOString().slice(0, 10),
  dueDate:        '',
  partyName:      'Sample Customer',
  partyCompanyName: 'Acme Traders Pvt Ltd',
  partyAddress:   '12 Market Road, Mumbai, Maharashtra',
  partyPhone:     '98765 43210',
  partyTaxId:     '27ABCDE1234F1Z5',
  paymentMethod:  'cash',
  subtotal:       125000,      // ₹1,250.00
  discountAmount: 5000,        // ₹50.00
  taxAmount:      21600,       // ₹216.00
  total:          141600,      // ₹1,416.00
  amountPaid:     100000,      // ₹1,000.00 (partial → shows balance line)
  status:         'partial',
  notes:          '',
  items: [
    { productName: 'Premium Widget',   sku: 'WID-001', unit: 'pcs', quantity: 2, unitPrice: 25000, discountPercent: 0, discountAmount: 0,    taxRate: 18, taxAmount: 9000, lineTotal: 59000, hsnCode: '8479' },
    { productName: 'Steel Bracket',    sku: 'BRK-114', unit: 'pcs', quantity: 5, unitPrice: 10000, discountPercent: 10, discountAmount: 5000, taxRate: 18, taxAmount: 8100, lineTotal: 53100, hsnCode: '7326' },
    { productName: 'Copper Wire Roll', sku: 'WIR-220', unit: 'mtr', quantity: 10, unitPrice: 2500, discountPercent: 0, discountAmount: 0,    taxRate: 18, taxAmount: 4500, lineTotal: 29500, hsnCode: '7408', serialNumbers: 'SN-8841' },
  ],
}

function InvoicePreviewPane({ business }: { business: BusinessInfo }) {
  const [pages, setPages]   = useState<string[] | null>(null)
  const [error, setError]   = useState(false)
  // Stable dependency: regenerate only when any business/template field changes
  const businessKey = JSON.stringify(business)

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      let uri: string | void
      try {
        uri = generateInvoicePdf(SAMPLE_PREVIEW_INVOICE, business, 'a4', 'datauristring')
      } catch {
        if (!cancelled) setError(true)
        return
      }
      if (typeof uri !== 'string') { if (!cancelled) setError(true); return }
      // Electron's built-in PDF viewer rejects jsPDF data URIs (renders a
      // blank/gray frame instead of the document), so the preview is
      // rasterised with pdf.js into images — the same approach PdfPreviewModal
      // uses for invoice previews everywhere else in the app.
      setPages(null)
      setError(false)
      pdfDataUriToImages(uri)
        .then((result) => { if (!cancelled) setPages(result.images) })
        .catch(() => { if (!cancelled) setError(true) })
    }, 400)
    return () => { cancelled = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessKey])

  return (
    <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Live Preview</p>
        <p className="text-[11px] text-slate-500">Sample data — updates as you change settings above</p>
      </div>
      {error ? (
        <p className="text-sm text-red-400">Could not render preview with the current settings.</p>
      ) : pages ? (
        <div className="rounded-lg border border-slate-700 bg-slate-950/60 overflow-y-auto p-3" style={{ maxHeight: 560 }}>
          <div className="flex flex-col items-center gap-3">
            {pages.map((src, i) => (
              <img key={i} src={src} alt={`Preview page ${i + 1}`} className="w-full max-w-md bg-white rounded shadow-lg" />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-center h-40 text-slate-500 text-sm">Generating preview…</div>
      )}
    </div>
  )
}

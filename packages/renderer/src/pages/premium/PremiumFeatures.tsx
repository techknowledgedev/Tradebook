import { useNavigate }    from 'react-router-dom'
import {
  MessageSquare, BarChart3, Palette, Cloud, RefreshCw,
  FileSpreadsheet, Globe, FileBarChart2, ScanBarcode,
  Mail, Star, Lock, CheckCircle2, ArrowRight,
  Zap, ClipboardList,
} from 'lucide-react'
import { useLicense, hasFeature } from '@/hooks/useLicense'

interface FeatureDef {
  id:          string
  icon:        React.ElementType
  iconColor:   string
  iconBg:      string
  title:       string
  description: string
  price:       string
  comingSoon?: boolean
}

const FEATURES: FeatureDef[] = [
  {
    id:          'whatsapp',
    icon:        MessageSquare,
    iconColor:   '#22c55e',
    iconBg:      'rgba(34,197,94,0.12)',
    title:       'WhatsApp Invoice Sharing',
    description: 'Send invoice and quotation PDFs directly through your own WhatsApp Business API.',
    price:       '₹999',
  },
  {
    id:          'sms',
    icon:        Zap,
    iconColor:   '#a78bfa',
    iconBg:      'rgba(167,139,250,0.12)',
    title:       'SMS Payment Reminders',
    description: 'Auto-send SMS reminders for outstanding balances.',
    price:       '₹999',
  },
  {
    id:          'quotations',
    icon:        ClipboardList,
    iconColor:   '#38bdf8',
    iconBg:      'rgba(56,189,248,0.12)',
    title:       'Quotation Module',
    description: 'Create, reserve stock for, share, and convert customer quotations into invoices.',
    price:       'â‚¹999',
  },
  {
    id:          'analytics',
    icon:        BarChart3,
    iconColor:   '#f59e0b',
    iconBg:      'rgba(245,158,11,0.12)',
    title:       'Advanced Reports & Analytics',
    description: 'Unlock the Reports analytics tab with KPI cards, trends, and top product charts.',
    price:       '₹999',
  },
  {
    id:          'templates',
    icon:        Palette,
    iconColor:   '#e879f9',
    iconBg:      'rgba(232,121,249,0.12)',
    title:       'Custom Invoice Templates',
    description: 'Choose from 10+ professional invoice layouts and brand with your colors.',
    price:       '₹999',
  },
  {
    id:          'cloud-backup',
    icon:        Cloud,
    iconColor:   '#38bdf8',
    iconBg:      'rgba(56,189,248,0.12)',
    title:       'Cloud Auto-Backup',
    description: 'Automatic daily backups to Google Drive. Never lose your data.',
    price:       '₹999',
  },
  {
    id:          'recurring',
    icon:        RefreshCw,
    iconColor:   '#fb923c',
    iconBg:      'rgba(251,146,60,0.12)',
    title:       'Recurring Invoices',
    description: 'Auto-generate invoices on a schedule for regular customers.',
    price:       '₹999',
  },
  {
    id:          'csv-import',
    icon:        FileSpreadsheet,
    iconColor:   '#34d399',
    iconBg:      'rgba(52,211,153,0.12)',
    title:       'Bulk CSV Import',
    description: 'Import thousands of products, customers, or transactions at once.',
    price:       '₹999',
  },
  {
    id:          'multi-currency',
    icon:        Globe,
    iconColor:   '#60a5fa',
    iconBg:      'rgba(96,165,250,0.12)',
    title:       'Multi-Currency per Invoice',
    description: 'Bill international clients in USD, EUR, AED, or any currency.',
    price:       '₹999',
  },
  {
    id:          'gst-filing',
    icon:        FileBarChart2,
    iconColor:   '#94a3b8',
    iconBg:      'rgba(148,163,184,0.12)',
    title:       'GST Filing Reports',
    description: 'Export GSTR-1, GSTR-3B ready data for filing with ClearTax/GSTN.',
    price:       '₹999',
    comingSoon:  true,
  },
  {
    id:          'barcode',
    icon:        ScanBarcode,
    iconColor:   '#f472b6',
    iconBg:      'rgba(244,114,182,0.12)',
    title:       'Barcode Scanner Integration',
    description: 'Use USB barcode scanners at POS checkout for faster billing.',
    price:       '₹999',
  },
  {
    id:          'email-reminders',
    icon:        Mail,
    iconColor:   '#818cf8',
    iconBg:      'rgba(129,140,248,0.12)',
    title:       'Email Reminders',
    description: 'Auto-send payment reminders via email with customisable templates.',
    price:       '₹999',
    comingSoon:  true,
  },
]

const BUNDLE_PRICE = '₹7,999'
const BUNDLE_SAVE  = '₹3,989'

function FeatureCard({ feature, owned }: { feature: FeatureDef; owned: boolean }) {
  const navigate = useNavigate()
  const Icon = feature.icon

  return (
    <div
      className="relative flex flex-col rounded-2xl border p-5 transition-all duration-200"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: owned ? 'var(--accent-border)' : 'var(--border-color)',
        boxShadow: owned ? '0 0 0 1px var(--accent-border)' : undefined,
      }}
      onMouseEnter={(e) => {
        if (!owned) (e.currentTarget as HTMLElement).style.borderColor = 'var(--border-subtle)'
      }}
      onMouseLeave={(e) => {
        if (!owned) (e.currentTarget as HTMLElement).style.borderColor = 'var(--border-color)'
      }}
    >
      {/* Coming soon badge */}
      {feature.comingSoon && !owned && (
        <span
          className="absolute top-3.5 right-3.5 text-[10px] font-semibold uppercase tracking-widest px-2 py-0.5 rounded-full"
          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
        >
          Coming Soon
        </span>
      )}

      {/* Owned badge */}
      {owned && (
        <span
          className="absolute top-3.5 right-3.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest px-2 py-0.5 rounded-full"
          style={{ backgroundColor: 'var(--accent-muted)', color: 'var(--accent)' }}
        >
          <CheckCircle2 size={10} />
          Owned
        </span>
      )}

      {/* Icon */}
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center mb-4 flex-shrink-0"
        style={{ backgroundColor: feature.iconBg }}
      >
        <Icon size={22} style={{ color: feature.iconColor }} />
      </div>

      {/* Content */}
      <h3 className="text-[14px] font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>
        {feature.title}
      </h3>
      <p className="text-[12px] leading-relaxed flex-1" style={{ color: 'var(--text-muted)' }}>
        {feature.description}
      </p>

      {/* Price + CTA */}
      <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        {!feature.comingSoon && !owned && (
          <p className="text-[15px] font-bold mb-3" style={{ color: '#f59e0b' }}>
            {feature.price} <span className="text-[11px] font-normal" style={{ color: 'var(--text-muted)' }}>one-time</span>
          </p>
        )}
        {owned && (
          <p className="text-[13px] font-medium" style={{ color: 'var(--status-success)' }}>
            ✓ Activated
          </p>
        )}
        {!owned && !feature.comingSoon && (
          <button
            onClick={() => navigate('/settings', { state: { section: 'license' } })}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[12px] font-semibold transition-all duration-150"
            style={{
              backgroundColor: 'rgba(245,158,11,0.12)',
              color: '#f59e0b',
              border: '1px solid rgba(245,158,11,0.25)',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'rgba(245,158,11,0.20)' }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'rgba(245,158,11,0.12)' }}
          >
            Get This Feature <ArrowRight size={12} />
          </button>
        )}
        {!owned && feature.comingSoon && (
          <button
            className="w-full py-2 rounded-xl text-[12px] font-medium cursor-default"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
            disabled
          >
            Notify Me
          </button>
        )}
      </div>
    </div>
  )
}

export default function PremiumFeatures() {
  const { payload } = useLicense()
  const navigate    = useNavigate()
  const allUnlocked = payload?.features.includes('all') ?? false

  const ownedCount = FEATURES.filter(f => hasFeature(payload, f.id)).length

  return (
    <div className="max-w-5xl mx-auto pb-12 animate-fade-in">
      {/* Page header */}
      <div className="flex items-center gap-4 mb-8">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg, #f59e0b, #f97316)' }}
        >
          <Star size={22} className="text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Premium Features
          </h1>
          <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
            One-time purchase per feature · ₹999 each (~$12 USD) · No subscription
          </p>
        </div>
        {payload && (
          <div
            className="ml-auto flex items-center gap-2 px-4 py-2 rounded-xl text-[12px] font-semibold"
            style={{ backgroundColor: 'var(--accent-muted)', color: 'var(--accent)' }}
          >
            <CheckCircle2 size={14} />
            {allUnlocked ? 'All features unlocked' : `${ownedCount} / ${FEATURES.length} owned`}
          </div>
        )}
      </div>

      {/* Info banner */}
      {!payload && (
        <div
          className="flex items-start gap-3 px-4 py-3.5 rounded-xl border mb-8 text-[13px]"
          style={{
            backgroundColor: 'rgba(99,102,241,0.06)',
            borderColor: 'var(--accent-border)',
            color: 'var(--text-secondary)',
          }}
        >
          <Lock size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>TradeBook Core is 100% free forever.</strong>{' '}
            Premium features are optional one-time upgrades. Buy only what you need — no subscription, no lock-in.
          </span>
        </div>
      )}

      {/* Feature grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
        {FEATURES.map(feature => (
          <FeatureCard
            key={feature.id}
            feature={feature}
            owned={hasFeature(payload, feature.id)}
          />
        ))}
      </div>

      {/* Bundle CTA */}
      {!allUnlocked && (
        <div
          className="rounded-2xl border p-8 text-center"
          style={{
            background: 'linear-gradient(135deg, rgba(99,102,241,0.08) 0%, rgba(139,92,246,0.08) 100%)',
            borderColor: 'var(--accent-border)',
          }}
        >
          <h2 className="text-[17px] font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
            Need all Premium features?
          </h2>
          <p className="text-[13px] mb-5" style={{ color: 'var(--text-muted)' }}>
            Get all {FEATURES.length} premium features at once — best value for growing businesses.
          </p>
          <div className="mb-5">
            <span className="text-[28px] font-black" style={{ color: '#f59e0b' }}>{BUNDLE_PRICE}</span>
            <span className="text-[13px] ml-2" style={{ color: 'var(--text-muted)' }}>
              one-time <span style={{ color: '#22c55e' }}>(save {BUNDLE_SAVE})</span>
            </span>
          </div>
          <button
            onClick={() => navigate('/settings', { state: { section: 'license' } })}
            className="inline-flex items-center gap-2.5 px-8 py-3 rounded-xl font-semibold text-[14px] text-white transition-all duration-150"
            style={{ background: 'linear-gradient(135deg, #f59e0b, #f97316)' }}
            onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.9' }}
            onMouseLeave={(e) => { e.currentTarget.style.opacity = '1' }}
          >
            <Star size={16} />
            Get All Premium Features
          </button>
        </div>
      )}
    </div>
  )
}

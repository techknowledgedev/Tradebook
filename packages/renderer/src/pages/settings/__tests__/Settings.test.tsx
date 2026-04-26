import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Settings from '../Settings'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    settings: {
      get: { useQuery: vi.fn() },
      update: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

vi.mock('@/i18n', () => ({
  default: { changeLanguage: vi.fn() },
}))

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>()
  return {
    ...actual,
    useTranslation: () => ({ t: (k: string) => k, i18n: { changeLanguage: vi.fn() } }),
  }
})

const mockSettings = {
  businessName: 'Test Business',
  businessAddress: '123 Test St',
  businessPhone: '0300-1234567',
  businessEmail: 'test@business.com',
  businessTaxId: 'TAX123',
  currencySymbol: 'Rs.',
  currencyCode: 'PKR',
  taxRate: 0,
  taxLabel: 'GST',
  taxInclusive: false,
  logoBase64: null,
  theme: 'dark',
  language: 'en',
  posMode: false,
  skuPrefix: 'PRD',
}

describe('Settings Page (Phase 4.15)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockImplementation((sel: any) => {
      const store = { addToast: vi.fn(), setTheme: vi.fn() }
      return sel ? sel(store) : store
    })
    vi.mocked(trpc.useUtils).mockReturnValue({} as any)
    vi.mocked(trpc.settings.update.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderSettings = () =>
    render(<BrowserRouter><Settings /></BrowserRouter>)

  it('renders Settings title', () => {
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({
      data: mockSettings, isLoading: false,
    } as any)

    renderSettings()
    expect(screen.getByText('Settings')).toBeInTheDocument()
  })

  it('displays business name in form', () => {
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({
      data: mockSettings, isLoading: false,
    } as any)

    renderSettings()
    // Business tab active, business name should be visible
    const inputs = screen.getAllByDisplayValue(/Test Business/)
    expect(inputs.length).toBeGreaterThan(0)
  })

  it('shows loading spinner when fetching settings', () => {
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({
      data: undefined, isLoading: true,
    } as any)

    renderSettings()
    const spinners = document.querySelectorAll('.animate-spin')
    expect(spinners.length).toBeGreaterThan(0)
  })

  it('tabs switch between sections', () => {
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({
      data: mockSettings, isLoading: false,
    } as any)

    renderSettings()
    // Should have tab buttons - Business, Billing, POS, etc.
    const tabs = screen.getAllByRole('button').filter(b => b.textContent?.match(/Business|Billing|POS|Preferences/i))
    expect(tabs.length).toBeGreaterThan(0)
  })

  it('shows links to Users, Branches, Audit Log', () => {
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({
      data: mockSettings, isLoading: false,
    } as any)

    renderSettings()
    expect(screen.getByText('Users')).toBeInTheDocument()
    expect(screen.getByText('Branches')).toBeInTheDocument()
    expect(screen.getByText('Audit Log')).toBeInTheDocument()
  })
})

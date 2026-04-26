import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import Toast from '../Toast'
import { useUIStore } from '@/stores/ui.store'

// Mock the UI store
vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

describe('Toast', () => {
  let mockDismiss: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    mockDismiss = vi.fn()
    vi.mocked(useUIStore).mockImplementation((selector: any) => {
      const mockStore = { dismissToast: mockDismiss }
      return selector ? selector(mockStore) : mockStore
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders title', () => {
    render(<Toast id="1" type="success" title="Operation successful" />)
    expect(screen.getByText('Operation successful')).toBeInTheDocument()
  })

  it('renders message when provided', () => {
    render(<Toast id="1" type="info" title="Info" message="Additional details" />)
    expect(screen.getByText('Additional details')).toBeInTheDocument()
  })

  it('does not render message when not provided', () => {
    const { container } = render(<Toast id="1" type="success" title="Success" />)
    const messages = container.querySelectorAll('.text-xs')
    expect(messages).toHaveLength(0)
  })

  it('applies success styling', () => {
    const { container } = render(<Toast id="1" type="success" title="Success" />)
    const toast = container.firstChild
    expect(toast).toHaveClass('border-emerald-500/40')
  })

  it('applies error styling', () => {
    const { container } = render(<Toast id="1" type="error" title="Error" />)
    const toast = container.firstChild
    expect(toast).toHaveClass('border-red-500/40')
  })

  it('applies info styling', () => {
    const { container } = render(<Toast id="1" type="info" title="Info" />)
    const toast = container.firstChild
    expect(toast).toHaveClass('border-blue-500/40')
  })

  it('applies warning styling', () => {
    const { container } = render(<Toast id="1" type="warning" title="Warning" />)
    const toast = container.firstChild
    expect(toast).toHaveClass('border-amber-500/40')
  })

  it('calls dismiss when close button clicked', () => {
    render(<Toast id="toast-1" type="success" title="Success" />)
    const closeButton = screen.getByRole('button')
    fireEvent.click(closeButton)
    expect(mockDismiss).toHaveBeenCalledWith('toast-1')
  })

  it('auto-dismisses after 5 seconds', async () => {
    render(<Toast id="toast-2" type="success" title="Success" />)
    expect(mockDismiss).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(5000)
    expect(mockDismiss).toHaveBeenCalledWith('toast-2')
  })

  it('cleans up timer on unmount', () => {
    const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout')
    const { unmount } = render(<Toast id="1" type="success" title="Success" />)
    unmount()
    expect(clearTimeoutSpy).toHaveBeenCalled()
  })
})

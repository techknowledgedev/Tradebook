import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SearchInput from '../SearchInput'

describe('SearchInput', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders with placeholder', () => {
    render(<SearchInput value="" onChange={vi.fn()} placeholder="Search products..." />)
    expect(screen.getByPlaceholderText('Search products...')).toBeInTheDocument()
  })

  it('displays current value', () => {
    render(<SearchInput value="test query" onChange={vi.fn()} />)
    const input = screen.getByRole('searchbox')
    expect(input).toHaveValue('test query')
  })

  it('updates local state immediately when typing', () => {
    render(<SearchInput value="" onChange={vi.fn()} />)
    const input = screen.getByRole('searchbox')
    fireEvent.change(input, { target: { value: 'new' } })
    expect(input).toHaveValue('new')
  })

  it('debounces onChange callback', async () => {
    const onChange = vi.fn()
    render(<SearchInput value="" onChange={onChange} debounce={300} />)
    const input = screen.getByRole('searchbox')

    fireEvent.change(input, { target: { value: 'test' } })
    expect(onChange).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(300)
    expect(onChange).toHaveBeenCalledWith('test')
  })

  it('cancels previous timer on rapid typing', async () => {
    const onChange = vi.fn()
    render(<SearchInput value="" onChange={onChange} debounce={300} />)
    const input = screen.getByRole('searchbox')

    fireEvent.change(input, { target: { value: 't' } })
    await vi.advanceTimersByTimeAsync(100)
    
    fireEvent.change(input, { target: { value: 'te' } })
    await vi.advanceTimersByTimeAsync(100)
    
    fireEvent.change(input, { target: { value: 'test' } })
    await vi.advanceTimersByTimeAsync(300)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('test')
  })

  it('uses custom debounce delay', async () => {
    const onChange = vi.fn()
    render(<SearchInput value="" onChange={onChange} debounce={500} />)
    const input = screen.getByRole('searchbox')

    fireEvent.change(input, { target: { value: 'test' } })
    
    await vi.advanceTimersByTimeAsync(300)
    expect(onChange).not.toHaveBeenCalled()
    
    await vi.advanceTimersByTimeAsync(200)
    expect(onChange).toHaveBeenCalledWith('test')
  })

  it('syncs external value changes to local state', () => {
    const { rerender } = render(<SearchInput value="initial" onChange={vi.fn()} />)
    const input = screen.getByRole('searchbox')
    expect(input).toHaveValue('initial')

    rerender(<SearchInput value="updated externally" onChange={vi.fn()} />)
    expect(input).toHaveValue('updated externally')
  })

  it('does not call onChange if value unchanged after debounce', async () => {
    const onChange = vi.fn()
    render(<SearchInput value="same" onChange={onChange} debounce={300} />)
    
    // Value is already "same", so onChange shouldn't fire even after debounce
    vi.advanceTimersByTime(300)
    await vi.runAllTimersAsync()
    
    expect(onChange).not.toHaveBeenCalled()
  })
})

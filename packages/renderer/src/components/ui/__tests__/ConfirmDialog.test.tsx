import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ConfirmDialog from '../ConfirmDialog'

describe('ConfirmDialog', () => {
  const defaultProps = {
    open: true,
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
  }

  it('renders with default title and message', () => {
    render(<ConfirmDialog {...defaultProps} />)
    expect(screen.getByText('Are you sure?')).toBeInTheDocument()
    expect(screen.getByText('This action cannot be undone.')).toBeInTheDocument()
  })

  it('renders with custom title and message', () => {
    render(<ConfirmDialog {...defaultProps} title="Delete User" message="User will be permanently removed." />)
    expect(screen.getByText('Delete User')).toBeInTheDocument()
    expect(screen.getByText('User will be permanently removed.')).toBeInTheDocument()
  })

  it('calls onConfirm when confirm button clicked', () => {
    const onConfirm = vi.fn()
    render(<ConfirmDialog {...defaultProps} onConfirm={onConfirm} />)
    const confirmButton = screen.getByRole('button', { name: /delete/i })
    fireEvent.click(confirmButton)
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('calls onCancel when cancel button clicked', () => {
    const onCancel = vi.fn()
    render(<ConfirmDialog {...defaultProps} onCancel={onCancel} />)
    const cancelButton = screen.getByRole('button', { name: /cancel/i })
    fireEvent.click(cancelButton)
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('renders with custom confirm label', () => {
    render(<ConfirmDialog {...defaultProps} confirmLabel="Remove" />)
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()
  })

  it('disables confirm button when loading', () => {
    render(<ConfirmDialog {...defaultProps} loading={true} />)
    const confirmButton = screen.getByRole('button', { name: /deleting/i })
    expect(confirmButton).toBeDisabled()
  })

  it('shows loading state with spinner', () => {
    render(<ConfirmDialog {...defaultProps} loading={true} />)
    expect(screen.getByText('Deleting…')).toBeInTheDocument()
  })

  it('does not render when open=false', () => {
    render(<ConfirmDialog {...defaultProps} open={false} />)
    expect(screen.queryByText('Are you sure?')).not.toBeInTheDocument()
  })
})

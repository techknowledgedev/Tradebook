import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import Badge, { statusVariant } from '../Badge'

describe('Badge component', () => {
  it('renders label text', () => {
    render(<Badge label="Test Label" />)
    expect(screen.getByText('Test Label')).toBeInTheDocument()
  })

  // Assert the colour family, not the exact opacity token — theme refreshes
  // tune opacities without changing the badge's semantic colour.
  it('applies gray variant by default', () => {
    const { container } = render(<Badge label="Default" />)
    const badge = container.firstChild as HTMLElement
    expect(badge.className).toMatch(/bg-slate-500\//)
  })

  it('applies green variant when specified', () => {
    const { container } = render(<Badge label="Success" variant="green" />)
    const badge = container.firstChild as HTMLElement
    expect(badge.className).toMatch(/bg-emerald-500\//)
  })

  it('applies red variant when specified', () => {
    const { container } = render(<Badge label="Error" variant="red" />)
    const badge = container.firstChild as HTMLElement
    expect(badge.className).toMatch(/bg-red-500\//)
  })

  it('applies yellow variant when specified', () => {
    const { container } = render(<Badge label="Warning" variant="yellow" />)
    const badge = container.firstChild as HTMLElement
    expect(badge.className).toMatch(/bg-yellow-500\//)
  })
})

describe('statusVariant helper', () => {
  it('returns green for paid status', () => {
    expect(statusVariant('paid')).toBe('green')
  })

  it('returns yellow for partial status', () => {
    expect(statusVariant('partial')).toBe('yellow')
  })

  it('returns blue for confirmed status', () => {
    expect(statusVariant('confirmed')).toBe('blue')
  })

  it('returns red for cancelled status', () => {
    expect(statusVariant('cancelled')).toBe('red')
  })

  it('returns orange for overdue status', () => {
    expect(statusVariant('overdue')).toBe('orange')
  })

  it('returns gray for unknown status', () => {
    expect(statusVariant('unknown')).toBe('gray')
  })
})

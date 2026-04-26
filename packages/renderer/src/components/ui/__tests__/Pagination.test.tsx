import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import Pagination from '../Pagination'

describe('Pagination', () => {
  const defaultProps = {
    page: 2,
    perPage: 10,
    total: 50,
    onPage: vi.fn(),
  }

  it('displays correct range text', () => {
    render(<Pagination {...defaultProps} />)
    expect(screen.getByText('Showing 11–20 of 50')).toBeInTheDocument()
  })

  it('displays correct page count', () => {
    render(<Pagination {...defaultProps} />)
    expect(screen.getByText('2 / 5')).toBeInTheDocument()
  })

  it('calls onPage with previous page when prev clicked', () => {
    const onPage = vi.fn()
    render(<Pagination {...defaultProps} onPage={onPage} />)
    const prevButton = screen.getAllByRole('button')[0] // ChevronLeft
    fireEvent.click(prevButton)
    expect(onPage).toHaveBeenCalledWith(1)
  })

  it('calls onPage with next page when next clicked', () => {
    const onPage = vi.fn()
    render(<Pagination {...defaultProps} onPage={onPage} />)
    const nextButton = screen.getAllByRole('button')[1] // ChevronRight
    fireEvent.click(nextButton)
    expect(onPage).toHaveBeenCalledWith(3)
  })

  it('disables prev button on first page', () => {
    render(<Pagination {...defaultProps} page={1} />)
    const prevButton = screen.getAllByRole('button')[0]
    expect(prevButton).toBeDisabled()
  })

  it('disables next button on last page', () => {
    render(<Pagination {...defaultProps} page={5} />)
    const nextButton = screen.getAllByRole('button')[1]
    expect(nextButton).toBeDisabled()
  })

  it('shows 0–0 of 0 when total is 0', () => {
    render(<Pagination {...defaultProps} total={0} page={1} />)
    expect(screen.getByText('Showing 0–0 of 0')).toBeInTheDocument()
  })

  it('calculates last page range correctly', () => {
    render(<Pagination {...defaultProps} page={5} total={45} />)
    expect(screen.getByText('Showing 41–45 of 45')).toBeInTheDocument()
  })

  it('handles single page correctly', () => {
    render(<Pagination {...defaultProps} page={1} total={5} perPage={10} />)
    expect(screen.getByText('1 / 1')).toBeInTheDocument()
    expect(screen.getAllByRole('button')[0]).toBeDisabled() // Prev
    expect(screen.getAllByRole('button')[1]).toBeDisabled() // Next
  })
})

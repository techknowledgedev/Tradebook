import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  fmtDate,
  fmtDateTime,
  todayISO,
  firstDayOfMonth,
  fmtCompact,
  pluralise,
} from '../formatters'

describe('fmtDate', () => {
  it('formats valid ISO date string', () => {
    expect(fmtDate('2025-01-15')).toBe('15 Jan 2025')
  })
  it('returns em-dash for null', () => {
    expect(fmtDate(null)).toBe('—')
  })
  it('returns em-dash for undefined', () => {
    expect(fmtDate(undefined)).toBe('—')
  })
  it('returns em-dash for invalid string', () => {
    expect(fmtDate('not-a-date')).toBe('—')
  })
  it('formats with custom format', () => {
    expect(fmtDate('2025-06-01', 'yyyy/MM/dd')).toBe('2025/06/01')
  })
})

describe('fmtDateTime', () => {
  it('formats ISO datetime string', () => {
    // Parse as UTC — date-fns parseISO parses as local time offset
    const result = fmtDateTime('2025-01-15T10:30:00.000Z')
    // The date part should be present
    expect(result).toContain('Jan 2025')
    expect(result).toMatch(/\d{2}:\d{2}/)
  })
  it('returns em-dash for null', () => {
    expect(fmtDateTime(null)).toBe('—')
  })
})

describe('todayISO', () => {
  it('returns a valid YYYY-MM-DD string', () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('matches current date', () => {
    const today = new Date().toISOString().slice(0, 10)
    expect(todayISO()).toBe(today)
  })
})

describe('firstDayOfMonth', () => {
  it('returns YYYY-MM-01 format', () => {
    expect(firstDayOfMonth()).toMatch(/^\d{4}-\d{2}-01$/)
  })
  it('day part is always 01', () => {
    const result = firstDayOfMonth()
    expect(result.slice(-2)).toBe('01')
  })
})

describe('fmtCompact', () => {
  it('formats thousands with K suffix', () => {
    // 100000 paisa = Rs.1000
    expect(fmtCompact(100000)).toBe('1.0K')
  })
  it('formats millions with M suffix', () => {
    // 100000000 paisa = Rs.1,000,000
    expect(fmtCompact(100000000)).toBe('1.0M')
  })
  it('formats billions with B suffix', () => {
    // 100000000000 paisa = Rs.1,000,000,000
    expect(fmtCompact(100000000000)).toBe('1.0B')
  })
  it('formats small amounts without suffix', () => {
    // 9999 paisa = Rs.99.99
    expect(fmtCompact(9999)).toBe('99.99')
  })
  it('formats zero', () => {
    expect(fmtCompact(0)).toBe('0.00')
  })
})

describe('pluralise', () => {
  it('returns singular for count 1', () => {
    expect(pluralise(1, 'item')).toBe('item')
  })
  it('returns plural for count 0', () => {
    expect(pluralise(0, 'item')).toBe('items')
  })
  it('returns plural for count 2', () => {
    expect(pluralise(2, 'item')).toBe('items')
  })
  it('uses custom plural form', () => {
    expect(pluralise(2, 'child', 'children')).toBe('children')
  })
  it('singular for 1 with custom plural', () => {
    expect(pluralise(1, 'child', 'children')).toBe('child')
  })
})

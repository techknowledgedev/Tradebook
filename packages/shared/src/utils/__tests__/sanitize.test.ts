import { describe, it, expect } from 'vitest'
import { stripHtml, containsXss, sanitizeText, sanitizeForLog, isSafePath } from '../sanitize'

describe('stripHtml', () => {
  it('removes simple HTML tag', () => {
    expect(stripHtml('<b>hello</b>')).toBe('hello')
  })
  it('removes multiple tags', () => {
    expect(stripHtml('<div><p>text</p></div>')).toBe('text')
  })
  it('leaves plain text unchanged', () => {
    expect(stripHtml('hello world')).toBe('hello world')
  })
  it('removes script tags', () => {
    expect(stripHtml('<script>alert(1)</script>')).toBe('alert(1)')
  })
  it('handles self-closing tags', () => {
    expect(stripHtml('line<br/>break')).toBe('linebreak')
  })
})

describe('containsXss', () => {
  it('detects script tag', () => {
    expect(containsXss('<script>alert(1)</script>')).toBe(true)
  })
  it('detects javascript: protocol', () => {
    expect(containsXss('javascript:alert(1)')).toBe(true)
  })
  it('detects inline event handler', () => {
    expect(containsXss('onclick=alert(1)')).toBe(true)
  })
  it('detects data:text/html', () => {
    expect(containsXss('data:text/html,<h1>hello</h1>')).toBe(true)
  })
  it('passes clean text', () => {
    expect(containsXss('Hello, my name is John')).toBe(false)
  })
  it('passes empty string', () => {
    expect(containsXss('')).toBe(false)
  })
})

describe('sanitizeText', () => {
  it('trims whitespace', () => {
    expect(sanitizeText('  hello  ')).toBe('hello')
  })
  it('strips HTML tags', () => {
    expect(sanitizeText('<b>bold</b>')).toBe('bold')
  })
  it('enforces maxLength', () => {
    expect(sanitizeText('hello world', 5)).toBe('hello')
  })
  it('no maxLength returns full string', () => {
    expect(sanitizeText('hello')).toBe('hello')
  })
})

describe('sanitizeForLog', () => {
  it('redacts password field', () => {
    const result = sanitizeForLog({ username: 'admin', password: 'secret' }) as Record<string, unknown>
    expect(result['password']).toBe('[REDACTED]')
    expect(result['username']).toBe('admin')
  })
  it('redacts passwordHash field', () => {
    const result = sanitizeForLog({ passwordHash: '$2b$12$hash' }) as Record<string, unknown>
    expect(result['passwordHash']).toBe('[REDACTED]')
  })
  it('redacts token field', () => {
    const result = sanitizeForLog({ token: 'abc123' }) as Record<string, unknown>
    expect(result['token']).toBe('[REDACTED]')
  })
  it('strips HTML from string values', () => {
    const result = sanitizeForLog({ name: '<b>John</b>' }) as Record<string, unknown>
    expect(result['name']).toBe('John')
  })
  it('handles arrays', () => {
    const result = sanitizeForLog([' hello ']) as string[]
    expect(result[0]).toBe('hello')
  })
  it('returns primitives unchanged (numbers)', () => {
    expect(sanitizeForLog(42)).toBe(42)
  })
})

describe('isSafePath', () => {
  it('accepts normal relative path', () => {
    expect(isSafePath('backups/file.db')).toBe(true)
  })
  it('rejects path traversal', () => {
    expect(isSafePath('../etc/passwd')).toBe(false)
  })
  it('rejects absolute path', () => {
    expect(isSafePath('/etc/passwd')).toBe(false)
  })
  it('rejects path with null byte', () => {
    expect(isSafePath('file\x00.db')).toBe(false)
  })
  it('accepts filename only', () => {
    expect(isSafePath('backup.db')).toBe(true)
  })
})

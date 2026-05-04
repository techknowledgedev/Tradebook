import { fileURLToPath } from 'url'
import { dirname, resolve } from 'path'

// Use absolute paths so Tailwind scans the right files regardless of
// where the process is launched from (e.g., electron-vite from packages/desktop)
const __filename = fileURLToPath(import.meta.url)
const __dirname  = dirname(__filename)

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    resolve(__dirname, './index.html'),
    resolve(__dirname, './src/**/*.{ts,tsx}'),
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50:  '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
        // CSS-variable-backed semantic tokens usable as Tailwind classes
        app:      'var(--bg-app)',
        sidebar:  'var(--bg-sidebar)',
        surface:  'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        card:     'var(--bg-card)',
        border:   'var(--border-color)',
        accent:   'var(--accent)',
      },
      textColor: {
        primary:   'var(--text-primary)',
        secondary: 'var(--text-secondary)',
        muted:     'var(--text-muted)',
        accent:    'var(--accent)',
      },
      borderColor: {
        DEFAULT: 'var(--border-color)',
        subtle:  'var(--border-subtle)',
        accent:  'var(--accent-border)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      boxShadow: {
        'sm-theme': 'var(--shadow-sm)',
        'md-theme': 'var(--shadow-md)',
      },
      animation: {
        'spin-slow':  'spin 2s linear infinite',
        'fade-in':    'fadeIn 0.15s ease-in',
        'slide-up':   'slideUp 0.2s ease-out',
        'slide-in':   'slideIn 0.2s ease-out',
      },
      keyframes: {
        fadeIn:  { from: { opacity: '0' },            to: { opacity: '1' } },
        slideUp: { from: { transform: 'translateY(8px)', opacity: '0' }, to: { transform: 'translateY(0)', opacity: '1' } },
        slideIn: { from: { transform: 'translateX(-8px)', opacity: '0' }, to: { transform: 'translateX(0)', opacity: '1' } },
      },
    },
  },
  plugins: [],
}

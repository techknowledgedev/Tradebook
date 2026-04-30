import { useState, useEffect } from 'react'
import { Search } from 'lucide-react'

interface SearchInputProps {
  value:       string
  onChange:    (v: string) => void
  placeholder?: string
  className?:  string
  debounce?:   number  // Debounce delay in ms (default: 300)
}

export default function SearchInput({ value, onChange, placeholder = 'Search…', className = '', debounce = 300 }: SearchInputProps) {
  const [localValue, setLocalValue] = useState(value)

  // Sync external value changes to local state
  useEffect(() => {
    setLocalValue(value)
  }, [value])

  // Debounce onChange callback
  useEffect(() => {
    const timer = setTimeout(() => {
      if (localValue !== value) {
        onChange(localValue)
      }
    }, debounce)

    return () => clearTimeout(timer)
  }, [localValue, debounce, onChange, value])

  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
      <input
        type="search"
        value={localValue}
        onChange={(e) => setLocalValue(e.target.value)}
        placeholder={placeholder}
        className="input w-full pl-9 pr-4"
      />
    </div>
  )
}

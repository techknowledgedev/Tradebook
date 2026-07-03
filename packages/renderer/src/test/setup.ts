import '@testing-library/jest-dom'

// jsdom in this environment does not provide localStorage — pages read printer
// preferences and UI state from it, so stub a minimal in-memory implementation.
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map<string, string>()
  const localStorageMock: Storage = {
    get length() { return store.size },
    clear:   () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key:     (index: number) => [...store.keys()][index] ?? null,
    removeItem: (key: string) => { store.delete(key) },
    setItem: (key: string, value: string) => { store.set(key, String(value)) },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true })
  Object.defineProperty(globalThis, 'sessionStorage', { value: localStorageMock, writable: true })
}

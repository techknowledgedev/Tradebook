import { resolve }  from 'path'
import { defineConfig } from 'vite'
import react       from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@':                 resolve(__dirname, 'src'),
      '@tradebook/shared': resolve(__dirname, '../shared/src'),
    },
  },
  define: {
    // On web, __ELECTRON__ is false
    'window.__ELECTRON__': JSON.stringify(false),
  },
  server: {
    port: 5173,
    proxy: {
      '/trpc': {
        target:    'http://localhost:3000',
        changeOrigin: true,
      },
      '/auth': {
        target:    'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: '../server/public',
    emptyOutDir: true,
  },
})

import { resolve }                          from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react                                 from '@vitejs/plugin-react'
import tailwindcss                           from 'tailwindcss'
import autoprefixer                          from 'autoprefixer'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@tradebook/shared'] })],
    resolve: {
      alias: {
        '@tradebook/shared': resolve(__dirname, '../shared/src'),
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ['@tradebook/shared'] })],
    resolve: {
      alias: {
        '@tradebook/shared': resolve(__dirname, '../shared/src'),
      },
    },
  },
  renderer: {
    root:    resolve(__dirname, '../renderer'),
    build:   {
      outDir: resolve(__dirname, 'out/renderer'),
      rollupOptions: {
        input: resolve(__dirname, '../renderer/index.html'),
      },
    },
    resolve: {
      alias: {
        '@':                  resolve(__dirname, '../renderer/src'),
        '@tradebook/shared':  resolve(__dirname, '../shared/src'),
      },
    },
    plugins: [react()],
    define: {
      'window.__ELECTRON__': 'true',
    },
    css: {
      postcss: {
        plugins: [
          tailwindcss({ config: resolve(__dirname, '../renderer/tailwind.config.js') }),
          autoprefixer(),
        ],
      },
    },
  },
})

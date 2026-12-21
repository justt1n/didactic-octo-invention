// Design-preview build: the real UI with comfy.ts swapped for a simulated backend, bundled into one file
// so it can be published as a claude.ai artifact. Not used by the ComfyUI-served app.
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const ui = path.resolve(import.meta.dirname, '..')

export default defineConfig({
  root: ui,
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: '@/lib/comfy', replacement: path.join(ui, 'preview/comfy.mock.ts') },
      { find: '@', replacement: path.join(ui, 'src') },
    ],
  },
  build: {
    outDir: path.join(ui, 'preview/dist'),
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})

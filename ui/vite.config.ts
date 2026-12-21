/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const comfy = 'http://127.0.0.1:8188'

export default defineConfig({
  base: '/xianxia/',
  plugins: [react(), tailwindcss()],
  // tests load config/minor_words.json the way App does at page load
  test: { setupFiles: ['vitest.setup.ts'] },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  server: {
    proxy: {
      '/xianxia/app.json': comfy,
      '/xianxia/minor_words.json': comfy,
      ...Object.fromEntries(['/prompt', '/queue', '/interrupt', '/api', '/internal', '/view'].map((p) => [p, comfy])),
      '/ws': { target: comfy, ws: true },
    },
  },
})

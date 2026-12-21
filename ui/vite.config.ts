import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const comfy = 'http://127.0.0.1:8188'

export default defineConfig({
  base: '/xianxia/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  server: {
    // config/ (minor word list) sits next to ui/
    fs: { allow: ['..'] },
    proxy: {
      '/xianxia/app.json': comfy,
      ...Object.fromEntries(['/prompt', '/queue', '/interrupt', '/api', '/internal', '/view'].map((p) => [p, comfy])),
      '/ws': { target: comfy, ws: true },
    },
  },
})

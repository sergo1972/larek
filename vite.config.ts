import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Обычная сборка ходит на сервер, сборка demo держит ту же базу SQLite прямо в браузере.
export default defineConfig(({ mode }) => ({
  // Относительные пути: демо работает и в подпапке GitHub Pages.
  base: './',
  plugins: [react()],
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
}))

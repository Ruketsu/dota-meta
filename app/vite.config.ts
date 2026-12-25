import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // Снимок данных вшивается в приложение: оно открывается и без интернета.
  publicDir: '../data/app',
  server: { port: 5183, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: 'es2022', copyPublicDir: true },
})

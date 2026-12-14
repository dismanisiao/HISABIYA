import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Keep Tauri on the same URL and report port conflicts immediately.
    port: 1420,
    strictPort: true,
    // Rust builds generate HTML that would otherwise reload the webview.
    watch: { ignored: ['**/src-tauri/**'] },
  },
})

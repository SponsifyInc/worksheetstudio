import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// assetsInlineLimit: keep PDFs from pdfs/ as separate files instead of inlining them
export default defineConfig({ plugins: [react()], base: './', build: { assetsInlineLimit: f => (f.endsWith('.pdf') ? false : undefined) } })

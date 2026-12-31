import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Les grosses bibliothèques sont rangées à part : elles ne sont téléchargées que par les pages qui s'en servent,
// et restent en cache du navigateur entre deux mises à jour du site.
export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('xlsx')) return 'lib-excel'
          if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('canvg') || id.includes('fflate')) return 'lib-pdf'
          if (id.includes('recharts') || id.includes('d3-') || id.includes('victory-vendor')) return 'lib-graphiques'
          if (id.includes('@supabase')) return 'lib-supabase'
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('react-router') || id.includes('scheduler')) return 'lib-react'
          return undefined
        },
      },
    },
  },
})

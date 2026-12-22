import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('recipes_500.json')) return 'recipes-library';
          if (id.includes('node_modules')) return 'vendor';
        }
      }
    }
  },
  server: {
    port: 5173,
    host: true
  }
});

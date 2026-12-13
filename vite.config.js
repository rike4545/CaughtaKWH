import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        // Split heavy vendor libraries into their own long-cached chunks so an app
        // change does not invalidate React, Recharts or Leaflet in browser caches.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'vendor-react';
          if (/[\\/]node_modules[\\/](recharts|d3-|victory-vendor)/.test(id)) return 'vendor-charts';
          if (/[\\/]node_modules[\\/]leaflet[\\/]/.test(id)) return 'vendor-map';
          return undefined;
        }
      }
    }
  }
});

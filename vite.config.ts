import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Single origin (principle II): the browser only talks to the dev server, which forwards
    // /api unchanged to the ecommerce-infra gateway. The gateway itself strips only /api.
    proxy: {
      '/api': { target: 'http://localhost:8090', changeOrigin: false },
    },
  },
  preview: {
    proxy: {
      '/api': { target: 'http://localhost:8090', changeOrigin: false },
    },
  },
  build: {
    // The manifest drives scripts/check-bundle-size.mjs (initial vs lazy chunks).
    manifest: true,
    sourcemap: false,
  },
});

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import { SECURITY_HEADERS } from './security-headers.config.ts';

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
    // The delivered app's headers (CSP and friends), so e2e and Lighthouse run under them.
    headers: SECURITY_HEADERS,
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

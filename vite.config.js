import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths keep the app working on a GitHub Pages project site.
  base: './',
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  build: {
    chunkSizeWarningLimit: 600,
  },
});

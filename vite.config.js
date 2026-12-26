import { defineConfig } from 'vite';

export default defineConfig({
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) }, // new code never meets old models from the browser's cache
  // Relative base so the same build works on GitHub Pages and locally.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});

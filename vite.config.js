import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the same build works on GitHub Pages and locally.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});

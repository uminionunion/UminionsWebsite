import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  build: {
    outDir: path.resolve(process.cwd(), 'dist'),
    emptyOutDir: true,
    // Quest 12 (2026-12-12): parts opened later (the Pantry map, the UmiMatch map) are split into dist/chunks/*.js and
    // load only when needed. All CSS stays in the one uhub.css. Chunks are fetched relative to uhub.js, so no preload helper.
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: path.resolve(process.cwd(), 'index.html'),
      output: {
        entryFileNames: 'uhub.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        // Old value (out of date, Quest 12): assetFileNames: 'uhub.[ext]'
        assetFileNames: (asset) => (asset.names?.[0] || asset.name || '').endsWith('.css') ? 'uhub.css' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

/**
 * Dedicated single-file offline build config for PathoLab Pro standalone HTML/Desktop packages.
 * Leaves normal web/PWA `vite.config.ts` untouched while emitting ONE classic IIFE JS bundle
 * (zero ES module imports/exports, zero missing vendor chunks) that runs 100% offline over file:///.
 */
export default defineConfig({
  base: './',
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve('.'),
    },
  },
  build: {
    outDir: 'dist-offline',
    emptyOutDir: true,
    target: ['es2015', 'chrome80', 'firefox78', 'edge80'],
    sourcemap: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100 * 1024 * 1024,
    rollupOptions: {
      output: {
        format: 'iife',
        name: 'PathoLabProApp',
        inlineDynamicImports: true,
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});

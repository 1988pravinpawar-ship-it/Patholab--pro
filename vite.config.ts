import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg', 'icon.ico'],
        manifest: {
          id: '/',
          name: 'PathoLab Pro - श्री समर्थ पॅथॉलॉजी लॅबोरेटरी',
          short_name: 'PathoLabPro',
          description: 'रक्त तपासणी, बिलिंग, डॉक्टर कमिशन, प्रिंट हिस्ट्री व संपूर्ण पॅथॉलॉजी लॅब व्यवस्थापन प्रणाली (v3.4 Clean Ergonomics + Live OTA)',
          theme_color: '#17324D',
          background_color: '#17324D',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/*.pdf', '**/*.exe', '**/*.zip', '**/*.bat', '**/*.tar.gz', 'archives/**', 'assets/aistudio/**', 'download-win7/**', 'win7-package/**', 'win7/**', 'PathoLab_Pro_*.html'],
          navigateFallbackDenylist: [
            /^\/PathoLab_Pro_/,
            /^\/PathoLabPro\.exe/,
            /^\/START_PATHOLAB_PRO\.bat/,
            /^\/SETUP_PATHOLAB_PRO\.bat/,
            /^\/download/,
            /^\/win7/,
            /^\/api\//,
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve('.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        'recharts',
        'motion',
        'motion/react',
        'docx',
        'pdf-lib',
      ],
    },
    build: {
      target: ['es2015', 'chrome80', 'firefox78', 'edge80'],
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/docx/')) return 'vendor-docx';
            if (id.includes('/pdf-lib/') || id.includes('/@pdf-lib/')) return 'vendor-pdf';
            if (id.includes('/recharts/') || id.includes('/d3-')) return 'vendor-charts';
            if (id.includes('/lucide-react/')) return 'vendor-icons';
            if (id.includes('/motion/') || id.includes('/framer-motion/')) return 'vendor-motion';
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio preview environment
      hmr: false,
      watch: null,
      warmup: {
        clientFiles: ['./index.html', './src/main.tsx', './src/App.tsx'],
      },
    },
  };
});

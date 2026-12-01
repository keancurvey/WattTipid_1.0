import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Served from https://<user>.github.io/WattTipid_1.0/ (PLAN.md Section 10).
const base = '/WattTipid_1.0/';

export default defineConfig({
  base,
  oxc: { jsx: { runtime: 'automatic' } },
  build: {
    // The app is one precached bundle that must open offline; recharts (the live chart) is part of it.
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      // react-router and lucide-react carry "use client" markers that mean nothing in a browser-only build.
      onLog(level, log, defaultHandler) {
        if (log.code === 'MODULE_LEVEL_DIRECTIVE') return;
        defaultHandler(level, log);
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'logo.png'],
      manifest: {
        id: base,
        name: 'WattTipid',
        short_name: 'WattTipid',
        description: "Track your shop's electricity use and cut avoidable power loss.",
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        theme_color: '#0A52A3',
        background_color: '#FFFFFF',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell, scripts, styles, the self-hosted font files and the icons work offline.
        globPatterns: ['**/*.{js,css,html,woff2,png,webmanifest}'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});

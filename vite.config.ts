import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/**
 * Relative URLs plus hash routing let the same build run from any folder, including
 * username.github.io/<any-repo-name>/, with no configuration.
 */
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      disable: mode === 'preview-page',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: null,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2}', 'icons/*.png', 'favicon.svg'],
        // Only the Latin fonts are kept offline. Other alphabets load on demand.
        globIgnores: ['splash/**', '**/inter-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,extra}*'],
      },
      manifest: {
        name: 'Tally', short_name: 'Tally',
        description: 'A private record of what you earn, spend and plan. Stored only on your device.',
        start_url: './', scope: './', display: 'standalone', orientation: 'any', lang: 'en-GB', dir: 'ltr',
        background_color: '#0f0f10', theme_color: '#0f0f10', categories: ['finance', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Add expense', url: './#/?add=expense', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Add income', url: './#/?add=income', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));

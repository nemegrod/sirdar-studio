/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The stylesheet of semantic-ui-css imports Lato from Google. The app has its own copy (LLD 5.14).
const withoutGoogleFonts = (): Plugin => ({
  name: 'without-google-fonts',
  enforce: 'pre',
  transform(code, id) {
    if (!/semantic-ui-css\/.*\.css/.test(id)) return null;
    const ownFonts = code.replace(
      /@import url\(https:\/\/fonts\.googleapis\.com[^)]*\);/,
      ''
    );
    if (ownFonts === code || ownFonts.includes('fonts.googleapis.com')) {
      this.error(
        `The import of Lato from Google could not be removed from ${id}. ` +
          'Change withoutGoogleFonts in vite.config.ts, or the app contacts Google.'
      );
    }
    return ownFonts;
  },
});

export default defineConfig({
  cacheDir: '../../node_modules/.vite/arrows-ts',

  server: {
    port: 4200,
    host: 'localhost',
    fs: { allow: ['../../'] },
  },

  preview: {
    port: 4300,
    host: 'localhost',
  },

  plugins: [react(), withoutGoogleFonts()],

  test: {
    globals: true,
    cache: {
      dir: '../../node_modules/.vitest',
    },
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
  },
});

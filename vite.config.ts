/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// GitHub Pages serves the app from /<repo-name>/. BASE_PATH can override (e.g. '/' for a custom domain).
const base = process.env.BASE_PATH ?? '/fretboard-designer/';
const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as {
  version: string;
};

export default defineConfig({
  base,
  plugins: [react()],
  // Shown in the footer.
  define: { __APP_VERSION__: JSON.stringify(version) },
  // The lazily loaded 3D view chunk (three.js + drei) is ~1 MB (~260 kB gzip); it is only fetched when the
  // 3D tab is opened, so the default 500 kB warning is not meaningful for it.
  build: { chunkSizeWarningLimit: 1100 },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});

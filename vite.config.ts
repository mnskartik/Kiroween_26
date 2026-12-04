import { defineConfig } from 'vitest/config';
import { cryptLive } from './vite-plugin-crypt-live.ts';

export default defineConfig({
  // Relative base so the build works on GitHub Pages project sites and any static host.
  base: './',
  plugins: [cryptLive()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

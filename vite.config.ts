import { defineConfig } from 'vitest/config';
import { cryptLive } from './vite-plugin-crypt-live.ts';

export default defineConfig({
  // Relative base so the build works on Vercel, sub-path hosts and any static host.
  base: './',
  plugins: [cryptLive()],
  build: {
    target: 'es2022',
    // three.js is ~550 kB minified on its own; it gets its own long-cached chunk.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            { name: 'gsap', test: /node_modules[\\/]gsap[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

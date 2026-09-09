import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    include: [
      'test/unit/**/*.{test,spec}.{ts,tsx}',
      'test/regression/**/*.{test,spec}.{ts,tsx}',
      'test/property/**/*.{test,spec}.{ts,tsx}',
    ],
    exclude: ['test/integration/**', 'test/e2e/**', 'test/exhaustive/**'],
    restoreMocks: true,
  },
});

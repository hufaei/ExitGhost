import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/ExitGhost/',
  test: {
    include: ['test/**/*.test.ts'],
    exclude: ['test/accept/**', '**/node_modules/**'],
    environment: 'node',
    passWithNoTests: true,
  },
});

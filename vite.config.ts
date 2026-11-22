import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/ExitGhost/',
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
  },
});

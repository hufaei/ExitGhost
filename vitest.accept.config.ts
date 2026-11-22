import { defineConfig } from 'vitest/config';

// Slow acceptance runs: pnpm test:accept
export default defineConfig({
  test: { include: ['test/accept/**/*.test.ts'], environment: 'node', testTimeout: 120_000 },
});

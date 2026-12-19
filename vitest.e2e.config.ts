import { defineConfig } from 'vitest/config';

// Headless-browser walkthroughs of the built single-file game (npm run e2e).
export default defineConfig({
  test: {
    include: ['e2e/**/*.e2e.ts'],
    testTimeout: 120_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});

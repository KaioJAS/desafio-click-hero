import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    globals: false,
    hookTimeout: 10000,
    pool: 'forks',
    testTimeout: 10000,
    coverage: {
      provider: 'v8',
    },
  },
});

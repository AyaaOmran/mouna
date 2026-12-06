import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: { fs: { allow: ['..'] } },
  test: {
    globals: false,
    fileParallelism: false,
    root: './',
    include: ['../test/**/*.e2e-spec.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});

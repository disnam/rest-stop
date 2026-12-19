import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: { outDir: 'dist', sourcemap: false },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});

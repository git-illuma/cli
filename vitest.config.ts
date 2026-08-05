import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.{test,spec}.ts'],
    globals: true,
    environment: 'node',
    coverage: {
      enabled: false,
      provider: 'v8',
      reporter: ['json-summary', 'text'],
      reportsDirectory: 'artifacts/coverage',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.{d,types}.ts',
        'src/**/types.ts',
        'src/**/index.ts',
        'src/cli.ts',
        'vitest.config.ts',
      ],
    },
  },
});

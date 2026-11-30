import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/shared/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.{ts,mjs}'],
      restoreMocks: true,
      unstubGlobals: true,
      coverage: {
        provider: 'v8',
        include: ['src/features/**/*.{ts,tsx}', 'src/shared/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/shared/test/**', 'src/**/index.ts'],
        reporter: ['text-summary', 'text', 'html'],
        thresholds: { lines: 80 },
      },
    },
  }),
);

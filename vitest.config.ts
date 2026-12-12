import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { sanitizeFactoryTracesRawPlugin } from './apps/studio/vite.config.ts';

export default defineConfig({
  test: {
    projects: [
      {
        root: './apps/studio',
        plugins: [sanitizeFactoryTracesRawPlugin(), react()],
        test: {
          name: 'studio',
          include: ['src/**/*.{test,spec}.{ts,tsx}'],
        },
      },
      {
        root: './packages/shared-contracts',
        test: {
          name: 'shared-contracts',
          include: ['src/**/*.{test,spec}.ts'],
        },
      },
      {
        root: './packages/runtime-server',
        test: {
          name: 'runtime-server',
          include: ['src/**/*.{test,spec}.ts'],
        },
      },
    ],
  },
});

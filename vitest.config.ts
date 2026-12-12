import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    include: ['server/**/*.test.ts', 'src/**/*.test.ts', 'scripts/**/*.test.ts', 'config/**/*.test.ts', 'client/src/**/*.test.ts', 'client/src/**/*.test.tsx'],
    environment: 'node',
    testTimeout: 30000,
  },
});

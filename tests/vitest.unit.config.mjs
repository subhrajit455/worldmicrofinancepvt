import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['backend/unit/**/*.test.js', 'frontend/**/*.test.js'],
    setupFiles: ['./helpers/networkBlock.js'],
    clearMocks: true,
    restoreMocks: true
  }
});

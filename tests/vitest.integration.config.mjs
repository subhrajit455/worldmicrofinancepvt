import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRequire = createRequire(path.resolve(__dirname, '../backend/package.json'));

export default defineConfig({
  resolve: {
    alias: {
      nodemailer: backendRequire.resolve('nodemailer')
    }
  },
  test: {
    environment: 'node',
    include: ['backend/integration/**/*.test.js'],
    setupFiles: ['./helpers/envSetup.js', './helpers/networkBlock.js'],
    fileParallelism: false,
    sequence: {
      concurrent: false
    },
    testTimeout: 30000,
    hookTimeout: 30000,
    clearMocks: true,
    restoreMocks: true
  }
});

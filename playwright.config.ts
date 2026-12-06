import { defineConfig } from '@playwright/test';

const port = '3311';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: {
    command: 'node --import tsx server/index.ts',
    url: `${baseURL}/api/health`,
    env: { NODE_ENV: 'production', PORT: port, PULSE_DB: ':memory:', PULSE_SENTIMENT: 'off' },
  },
});

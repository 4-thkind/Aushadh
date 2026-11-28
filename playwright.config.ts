import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4311',
    channel: process.env.CI ? undefined : 'msedge',
    headless: !!process.env.CI,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm start',
    url: 'http://127.0.0.1:4311/api/health',
    reuseExistingServer: false,
    env: { PORT: '4311', AUSHADH_DATA_DIR: mkdtempSync(path.join(os.tmpdir(), 'aushadh-e2e-')) },
  },
});

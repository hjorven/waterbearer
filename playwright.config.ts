import { defineConfig, firefox, webkit } from '@playwright/test';
import { existsSync } from 'node:fs';

// Six viewports from the design (4.1). Each test runs in English and German itself.
const sizes: [string, number, number, boolean][] = [
  ['pc-1440x900', 1440, 900, false],
  ['tabl-1180x820', 1180, 820, true],
  ['tabp-820x1180', 820, 1180, true],
  ['phone-390x844', 390, 844, true],
  ['phone-360x740', 360, 740, true],
  ['phonel-844x390', 844, 390, true],
];

// WebKit and Firefox run only where they are installed (this repo never installs browsers).
const installed = (t: { executablePath(): string }) => { try { return existsSync(t.executablePath()); } catch { return false; } };
const extra = [
  ...(installed(webkit) ? [{ name: 'webkit-phone-390x844', use: { browserName: 'webkit' as const, viewport: { width: 390, height: 844 }, hasTouch: true } }] : []),
  ...(installed(firefox) ? [{ name: 'firefox-pc-1440x900', use: { browserName: 'firefox' as const, viewport: { width: 1440, height: 900 } } }] : []),
];

const port = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    serviceWorkers: 'block',
    trace: 'off',
  },
  projects: [
    ...sizes.map(([name, width, height, hasTouch]) => ({
      name,
      use: { browserName: 'chromium' as const, viewport: { width, height }, hasTouch },
    })),
    ...extra,
  ],
  webServer: process.env.E2E_PORT ? undefined : {
    command: 'npx vite preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});

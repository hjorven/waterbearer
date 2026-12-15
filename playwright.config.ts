import { defineConfig, firefox, webkit } from '@playwright/test';
import { existsSync } from 'node:fs';

// Required sizes from the work order (plan v2 g.4). All run in Chromium; each test runs in English
// and German itself. The safe areas of the home-screen iPhone are simulated with --sat/--sab.
type Size = { name: string; width: number; height: number; dpr: number; touch: boolean };
export const SIZES: Size[] = [
  { name: 'iphone12-safari', width: 390, height: 664, dpr: 3, touch: true },
  { name: 'iphone12-pwa', width: 390, height: 844, dpr: 3, touch: true },
  { name: 'iphonese-safari', width: 375, height: 548, dpr: 2, touch: true },
  { name: 'phone-landscape', width: 844, height: 390, dpr: 3, touch: true },
  { name: 'android', width: 412, height: 915, dpr: 2.625, touch: true },
  { name: 'tablet-portrait', width: 820, height: 1180, dpr: 2, touch: true },
  { name: 'tablet-landscape', width: 1180, height: 820, dpr: 2, touch: true },
  { name: 'pc-1440', width: 1440, height: 900, dpr: 1, touch: false },
  { name: 'pc-1920', width: 1920, height: 1080, dpr: 1, touch: false },
];

// WebKit and Firefox run only where they are installed (PLAYWRIGHT_BROWSERS_PATH); this repo never installs browsers.
const installed = (t: { executablePath(): string }) => { try { return existsSync(t.executablePath()); } catch { return false; } };
const extra = [
  ...(installed(webkit) ? [{ name: 'webkit-iphone12', use: { browserName: 'webkit' as const, viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true } }] : []),
  ...(installed(firefox) ? [{ name: 'firefox-pc-1440', use: { browserName: 'firefox' as const, viewport: { width: 1440, height: 900 } } }] : []),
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
    ...SIZES.map((s) => ({
      name: s.name,
      use: { browserName: 'chromium' as const, viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, hasTouch: s.touch },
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

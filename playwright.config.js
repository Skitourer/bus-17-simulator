// @ts-check
/** Playwright setup: the game in a real browser, drawn in software so that every machine gets the same image. */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  // one reference per picture, whatever the system: the drawing is done by the browser's own software renderer
  snapshotPathTemplate: '{testDir}/reference/{arg}{ext}',
  // in CI a missing reference is a failure, never a new reference
  updateSnapshots: process.env.CI ? 'none' : 'missing',
  forbidOnly: Boolean(process.env.CI),
  // about a minute here, but the CI machines draw up to 20 times slower
  timeout: 600_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  expect: {
    // the same code gives the same image to the byte on one machine: this small margin is for other
    // processors and for the fonts of the signs
    toMatchSnapshot: { maxDiffPixels: 40, threshold: 0.1 },
  },
  use: {
    viewport: { width: 640, height: 360 },
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    launchOptions: {
      args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      // an installed Chromium instead of the one of `npx playwright install`
      executablePath: process.env.CHROMIUM_PATH || undefined,
    },
  },
  projects: [
    { name: 'visual', testMatch: 'visual.spec.js', fullyParallel: true },
    { name: 'performance', testMatch: 'performance.spec.js' },
  ],
});

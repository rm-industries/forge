import { defineConfig, devices } from '@playwright/test';

const deploymentUrl = process.env.DEPLOYMENT_URL ?? 'https://deployment.invalid/';

const protectedSite = Boolean(process.env.FORGE_SMOKE_HEADERS);

export default defineConfig({
  testDir: './tests/smoke',
  testMatch: '**/*.spec.ts',
  outputDir: 'test-results/smoke',
  forbidOnly: true,
  retries: 2,
  preserveOutput: protectedSite ? 'never' : 'always',
  reporter: protectedSite
    ? [['./tests/smoke/reporter.ts']]
    : process.env.GITLAB_CI
      ? [
          ['list'],
          ['junit', { outputFile: 'test-results/smoke.xml', includeProjectInTestName: true }],
          ['html', { open: 'never' }],
        ]
      : process.env.GITHUB_ACTIONS
        ? [['github'], ['html', { open: 'never' }]]
        : process.env.CI
          ? [['list'], ['html', { open: 'never' }]]
          : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: deploymentUrl,
    screenshot: protectedSite ? 'off' : 'only-on-failure',
    trace: protectedSite ? 'off' : 'retain-on-failure',
  },
});

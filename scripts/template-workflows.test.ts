import { readFileSync } from 'node:fs';

import { expect, test } from 'vitest';
import { parse } from 'yaml';

test('template lanes install authoring tools before validating the isolated consumer', () => {
  const github = parse(readFileSync(new URL('../.github/workflows/template.yml', import.meta.url), 'utf8'));
  const steps = github.jobs.runtime.steps;
  const authoringInstall = steps.findIndex(
    (step: { name?: string }) => step.name === 'Install authoring verification dependencies',
  );
  const verify = steps.findIndex((step: { run?: string }) => step.run?.includes('scripts/verify-consumer-lock.ts'));
  expect(authoringInstall).toBeGreaterThan(-1);
  expect(authoringInstall).toBeLessThan(verify);
  expect(steps[authoringInstall].run).toBe('npm ci');
  expect(steps[authoringInstall]['working-directory'] ?? '.').toBe('.');

  const gitlab = parse(readFileSync(new URL('../.gitlab/ci/template.yml', import.meta.url), 'utf8'));
  const prepare = gitlab['template-primary'].before_script;
  expect(prepare[0]).toBe('npm ci');
  expect(prepare.indexOf('cd /tmp/forge-template')).toBeGreaterThan(0);
  expect(prepare.slice(prepare.indexOf('cd /tmp/forge-template') + 1)).toContain('npm install');
});

test('template dependencies resolve freshly without scheduled npm update PRs', () => {
  const github = parse(readFileSync(new URL('../.github/workflows/template.yml', import.meta.url), 'utf8'));
  const steps = github.jobs.runtime.steps;
  const resolve = steps.findIndex((step: { name?: string }) => step.name === 'Resolve fresh template dependencies');
  const archive = steps.findIndex((step: { name?: string }) => step.name === 'Archive canonical source');
  expect(resolve).toBeGreaterThan(-1);
  expect(resolve).toBeLessThan(archive);
  expect(steps[resolve].run).toContain('npm install --package-lock-only');
  const dependabot = parse(readFileSync(new URL('../.github/dependabot.yml', import.meta.url), 'utf8'));
  expect(
    dependabot.updates.some(
      (update: { 'package-ecosystem': string; directory?: string }) =>
        update['package-ecosystem'] === 'npm' && update.directory === '/templates/default',
    ),
  ).toBe(false);
});

test('generated Dependabot config requires coordinated formatter version updates', () => {
  const dependabot = parse(
    readFileSync(new URL('../templates/default/.github/dependabot.yml', import.meta.url), 'utf8'),
  );
  const npm = dependabot.updates.find(
    (update: { 'package-ecosystem': string }) => update['package-ecosystem'] === 'npm',
  );

  for (const name of ['oxfmt', '@rm-industries/browser-oxfmt']) {
    expect(npm.ignore ?? []).toContainEqual({
      'dependency-name': name,
      'update-types': ['version-update:semver-major', 'version-update:semver-minor', 'version-update:semver-patch'],
    });
  }
});

test('template browser and Lighthouse lanes check the restored shared build without rebuilding it', () => {
  const github = parse(readFileSync(new URL('../.github/workflows/template.yml', import.meta.url), 'utf8'));
  const gitlab = parse(readFileSync(new URL('../.gitlab/ci/template.yml', import.meta.url), 'utf8'));
  const lanes = [
    [github.jobs.browser.steps.map((step: { run?: string }) => step.run ?? ''), 'npm run test:e2e:prebuilt'],
    [github.jobs.lighthouse.steps.map((step: { run?: string }) => step.run ?? ''), 'npm run lighthouse:ci:prebuilt'],
    [gitlab['template-browser'].script, 'npm run test:e2e:prebuilt'],
    [gitlab['template-lighthouse'].script, 'npm run lighthouse:ci:prebuilt'],
  ] as const;
  for (const [commands, check] of lanes) {
    expect(commands).toContain(check);
    const restore = commands.findIndex((run: string) => run.includes('build.tgz'));
    expect(restore).toBeGreaterThan(-1);
    expect(restore).toBeLessThan(commands.indexOf(check));
    expect(commands.some((run: string) => /npm run build\b/u.test(run))).toBe(false);
  }
});

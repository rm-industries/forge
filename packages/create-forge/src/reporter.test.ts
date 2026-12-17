import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import type { GeneratorOptions } from './options';
import { formatCompletion, supportsColor } from './reporter';

const options: GeneratorOptions = {
  destination: 'generated-site',
  repositoryRoot: 'generated-site',
  packageName: 'generated-site',
  siteName: 'Generated Site',
  description: 'A generated site',
  author: '',
  url: 'https://example.com',
  repository: '',
  install: true,
  git: true,
};

describe('completion output', () => {
  test('reports completed setup and path-aware commands without color', () => {
    expect(
      formatCompletion(options, {
        destination: join('/workspace', 'generated-site'),
        cwd: '/workspace',
        color: false,
      }),
    ).toMatchInlineSnapshot(`
      "✓ Created Generated Site in generated-site

      Setup
        Dependencies: installed
        Git repository: initialized

      GitHub setup
        Enable the GitHub dependency graph before opening your first pull request.
        See the README deployment setup for eligibility and troubleshooting.
        Create missing Dependabot labels: see "Dependabot labels" in README.md.

      Next steps
        cd generated-site
        npm run dev
      "
    `);
  });

  test('prints only commands still needed for skipped setup', () => {
    expect(
      formatCompletion(
        { ...options, install: false, git: false },
        { destination: '/workspace/site with spaces', cwd: '/workspace', color: false },
      ),
    ).toMatchInlineSnapshot(`
      "✓ Created Generated Site in site with spaces

      Setup
        Dependencies: skipped
        Git repository: skipped

      GitHub setup
        Enable the GitHub dependency graph before opening your first pull request.
        See the README deployment setup for eligibility and troubleshooting.
        Create missing Dependabot labels: see "Dependabot labels" in README.md.

      Next steps
        cd "site with spaces"
        npm install # creates your lockfile; use npm ci for later installs
        npm run dev
      "
    `);
  });

  test('omits cd when the project was created in the current directory', () => {
    expect(formatCompletion(options, { destination: '/workspace', cwd: '/workspace', color: false }))
      .toMatchInlineSnapshot(`
        "✓ Created Generated Site in .

        Setup
          Dependencies: installed
          Git repository: initialized

        GitHub setup
          Enable the GitHub dependency graph before opening your first pull request.
          See the README deployment setup for eligibility and troubleshooting.
          Create missing Dependabot labels: see "Dependabot labels" in README.md.

        Next steps
          npm run dev
        "
      `);
  });

  test('uses ANSI decoration without changing the wording', () => {
    expect(
      formatCompletion(options, {
        destination: '/workspace/generated-site',
        cwd: '/workspace',
        color: true,
      }),
    ).toMatchInlineSnapshot(`
      "[32m✓[39m Created Generated Site in generated-site

      [1mSetup[22m
        Dependencies: installed
        Git repository: initialized

      [1mGitHub setup[22m
        Enable the GitHub dependency graph before opening your first pull request.
        See the README deployment setup for eligibility and troubleshooting.
        Create missing Dependabot labels: see "Dependabot labels" in README.md.

      [1mNext steps[22m
        cd generated-site
        npm run dev
      "
    `);
  });
});

test('honors NO_COLOR even for a terminal', () => {
  expect(supportsColor({ NO_COLOR: '' }, true)).toBe(false);
  expect(supportsColor({}, true)).toBe(true);
  expect(supportsColor({}, false)).toBe(false);
});

test('reports the production deployment or its absence', () => {
  const site = { name: 'live', sourceBranch: 'main', target: 'github-pages' } as const;
  const report = (sourceBranch: string) =>
    formatCompletion({ ...options, deployments: [{ ...site, sourceBranch }] }, { destination: '.' });
  expect(report('main')).toContain('Production deployment: live (main)');
  expect(report('preview')).toContain('Production deployment: none');
});

test('warns when a preview CMS can edit production', () => {
  const site = { name: 'preview', sourceBranch: 'dev', target: 'github-pages', cms: true } as const;
  const report = formatCompletion({ ...options, deployments: [site] }, { destination: '.' });
  expect(report).toContain('Warning: preview CMS writes to the configured branch, which may be production');
});

test.each([
  [undefined, undefined, true],
  [['github'], undefined, true],
  [['github', 'gitlab'], undefined, true],
  [['gitlab', 'github'], 'gitlab', true],
  [['gitlab'], undefined, false],
] as const)('points %j projects with primary %s to Dependabot label setup: %s', (ciProviders, primaryCi, pointed) => {
  const report = formatCompletion(
    { ...options, ...(ciProviders ? { ciProviders: [...ciProviders] } : {}), ...(primaryCi ? { primaryCi } : {}) },
    { destination: '.', color: false },
  );
  const githubSetup = report.split('GitHub setup\n')[1]?.split('\n\n')[0] ?? '';
  expect(githubSetup.includes('Create missing Dependabot labels: see "Dependabot labels" in README.md.')).toBe(pointed);
  expect(report.includes('label')).toBe(pointed);
});

test('points Cloudflare owners to setup before pushing', () => {
  expect(
    formatCompletion(
      {
        ...options,
        deployments: [
          {
            name: 'production',
            sourceBranch: 'main',
            target: 'cloudflare-pages',
            project: 'example',
            url: 'https://example.com',
          },
        ],
      },
      { destination: '.' },
    ),
  ).toContain('Before pushing, complete Cloudflare Pages setup in README.md');
});

test('omits Cloudflare setup for external hosting', () => {
  expect(formatCompletion({ ...options, deployments: [] }, { destination: '.' })).not.toContain('Cloudflare');
});

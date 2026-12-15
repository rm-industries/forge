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

      Next steps
        cd generated-site
        npm run dev
        Create missing Dependabot labels: see "Dependabot labels" in README.md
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

      Next steps
        cd "site with spaces"
        npm install # creates your lockfile; use npm ci for later installs
        npm run dev
        Create missing Dependabot labels: see "Dependabot labels" in README.md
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

      Next steps
        npm run dev
        Create missing Dependabot labels: see "Dependabot labels" in README.md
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
      "\u001B[32m✓\u001B[39m Created Generated Site in generated-site

      \u001B[1mSetup\u001B[22m
        Dependencies: installed
        Git repository: initialized

      \u001B[1mNext steps\u001B[22m
        cd generated-site
        npm run dev
        Create missing Dependabot labels: see "Dependabot labels" in README.md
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
  [undefined, true],
  [['github'], true],
  [['github', 'gitlab'], true],
  [['gitlab'], false],
] as const)('points %j projects to Dependabot label setup: %s', (ciProviders, pointed) => {
  const report = formatCompletion(
    { ...options, ...(ciProviders ? { ciProviders: [...ciProviders] } : {}) },
    { destination: '.', color: false },
  );
  const nextSteps = report.split('Next steps\n')[1] ?? '';
  expect(nextSteps.includes('Create missing Dependabot labels: see "Dependabot labels" in README.md')).toBe(pointed);
  expect(report.includes('label')).toBe(pointed);
});

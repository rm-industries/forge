import { execFileSync } from 'node:child_process';
import { chmod, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { parse } from 'yaml';

import { copyMinimalTemplate } from '../scripts/copy-minimal-template.ts';
import { createDependabotLabelGuide, dependabotLabelGuidePlaceholder } from './dependabot-labels.ts';

const createdLabelPattern = /^create_missing_label (\S+) /gmu;
const defaults = fileURLToPath(new URL('../../../templates/default', import.meta.url));
let fixture: string;
const starters: Record<'default' | 'minimal', string> = { default: '', minimal: '' };

beforeAll(async () => {
  fixture = await mkdtemp(join(tmpdir(), 'forge-dependabot-labels-'));
  starters.default = join(fixture, 'default');
  starters.minimal = join(fixture, 'minimal');
  await cp(defaults, starters.default, {
    recursive: true,
    filter: (path) =>
      !['.astro', '.lighthouseci', 'coverage', 'dist', 'node_modules', 'playwright-report', 'test-results'].includes(
        basename(path),
      ),
  });
  await copyMinimalTemplate(starters.default, starters.minimal);
});

afterAll(async () => {
  await rm(fixture, { recursive: true, force: true });
});

const configuredLabels = async (starter: string) => {
  const config = parse(await readFile(join(starter, '.github', 'dependabot.yml'), 'utf8')) as {
    updates: Array<{ labels?: string[] }>;
  };
  return [...new Set(config.updates.flatMap((update) => update.labels ?? []))].sort();
};

describe.each(['default', 'minimal'] as const)('%s starter Dependabot labels', (starter) => {
  test('documents exactly the labels its Dependabot configuration uses', async () => {
    const guide = createDependabotLabelGuide(['github']);
    const documented = [...guide.matchAll(createdLabelPattern)].map((match) => match[1]).sort();
    expect(documented).toEqual(['dependencies', 'github-actions', 'npm']);
    expect(documented).toEqual(await configuredLabels(starters[starter]));
  });

  test('reserves one place in the README for GitHub label setup', async () => {
    const readme = await readFile(join(starters[starter], 'README.md'), 'utf8');
    expect(readme.split(dependabotLabelGuidePlaceholder)).toHaveLength(2);
    expect(readme).not.toContain('gh label');
  });
});

test('creates only missing labels and never rewrites existing ones', () => {
  const guide = createDependabotLabelGuide(['github', 'gitlab']);
  expect(guide).toContain('## Dependabot labels');
  const script = guide.split('```sh')[1]?.split('```')[0] ?? '';
  expect(script).toContain('gh label list');
  expect(script).toContain('gh label create');
  expect(script).not.toContain('--force');
  expect(guide).toMatch(/existing labels.*unchanged/isu);
});

test('running the script twice creates each missing label once and leaves existing labels alone', async () => {
  const script = createDependabotLabelGuide(['github']).split('```sh')[1]?.split('```')[0] ?? '';
  const bin = await mkdtemp(join(tmpdir(), 'forge-fake-gh-'));
  try {
    const labels = join(bin, 'labels');
    const calls = join(bin, 'calls');
    await writeFile(labels, 'Dependencies\nbug\n');
    await writeFile(calls, '');
    // A stand-in for the GitHub CLI: lists the label file and appends created labels to it.
    await writeFile(
      join(bin, 'gh'),
      `#!/bin/sh\necho "$*" >> '${calls}'\nif [ "$2" = list ]; then cat '${labels}'; else echo "$3" >> '${labels}'; fi\n`,
    );
    await chmod(join(bin, 'gh'), 0o755);
    const run = () =>
      execFileSync('sh', ['-e', '-c', script], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    run();
    run();
    const created = (await readFile(calls, 'utf8'))
      .split('\n')
      .filter((call) => call.startsWith('label create'))
      .map((call) => call.split(' ')[2]);
    expect(created).toEqual(['npm', 'github-actions']);
  } finally {
    await rm(bin, { recursive: true, force: true });
  }
});

test('omits GitHub label setup for GitLab-only projects', () => {
  expect(createDependabotLabelGuide(['gitlab'])).toBe('');
});

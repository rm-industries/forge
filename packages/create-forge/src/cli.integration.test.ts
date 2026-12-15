import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import { writeCi } from './ci/write.ts';
import { runCli } from './cli';
import { materializeProject } from './materialize';
import type { PromptAdapter } from './prompts';
import { formatCompletion } from './reporter';
import { templateTokens } from './template-tokens';

const fixtures: string[] = [];
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((fixture) => rm(fixture, { recursive: true, force: true })));
});

test('resolves a CI-safe invocation against a temporary destination', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'create-forge-cli-'));
  fixtures.push(fixture);
  const destination = join(fixture, 'generated-site');
  const result = await runCli([destination, '--yes', '--no-install', '--no-git'], '0.3.0-alpha.0', {
    interactive: false,
  });
  expect(result).toMatchObject({
    exitCode: 0,
    options: { destination, packageName: 'generated-site', install: false, git: false },
  });
});

test.each(['direct', 'editorial'])('accepts %s CMS publishing', async (mode) => {
  const result = await runCli(['--yes', '--cms-publish-mode', mode], '2.2.0', { interactive: false });
  expect(result).toMatchObject({ exitCode: 0, options: { cmsPublishMode: mode } });
});

test('rejects an unknown CMS publish mode with the supported choices', async () => {
  const result = await runCli(['--yes', '--cms-publish-mode', 'draft'], '2.2.0', { interactive: false });
  expect(result).toMatchObject({
    exitCode: 1,
    output: expect.stringContaining('--cms-publish-mode <mode>'),
  });
  expect(result.output).toContain('direct');
  expect(result.output).toContain('editorial');
});

const invalidDeploymentInputMessagePattern = /deployment|Deployment/;
test('accepts a structured deployment and rejects malformed or unsupported inputs before prompting', async () => {
  const deployment = { name: 'staging', sourceBranch: 'dev', target: 'gitlab-pages' };
  const result = await runCli(
    ['--yes', '--ci-providers', 'gitlab', '--deployment', JSON.stringify(deployment)],
    '1.1.1',
    { interactive: false },
  );
  expect(result.exitCode).toBe(0);
  expect(result.options?.deployments).toEqual([{ ...deployment, indexable: false, cms: false }]);
  for (const input of ['not-json', '{}', JSON.stringify({ ...deployment, target: 'cloudflare-pages' })]) {
    const invalid = await runCli(['--deployment', input], '1.1.1', { interactive: false });
    expect(invalid.exitCode).toBe(1);
    expect(invalid.output).toMatch(invalidDeploymentInputMessagePattern);
  }
  const repeated = await runCli(
    [
      '--yes',
      '--deployment',
      JSON.stringify({ ...deployment, target: 'github-pages' }),
      '--deployment',
      JSON.stringify({ ...deployment, target: 'github-pages' }),
    ],
    '1.1.1',
    { interactive: false },
  );
  expect(repeated.exitCode).toBe(1);
  expect(repeated.output).toMatch(invalidDeploymentInputMessagePattern);
});

test('opts in to ordered security.txt contacts and validates fixed expiration and root hosting', async () => {
  const contacts = ['mailto:security@example.test', 'https://example.test/report'];
  const expiration = new Date(Date.now() + 86_400_000).toISOString();
  const flags = [
    '--security-contact',
    contacts[0]!,
    '--security-contact',
    contacts[1]!,
    '--security-expires',
    expiration,
  ];
  const result = await runCli(['--yes', ...flags, '--url', 'https://example.test///'], '2.0.0', {
    interactive: false,
  });
  expect(result.options?.security).toEqual({ contacts, expiration: { fixed: expiration } });
  for (const invalid of [
    ['--security-txt'],
    [...flags.slice(0, -1), '2020-02-01T00:00:00Z'],
    [...flags, '--url', 'https://example.test/project/'],
    ['--security-contact', 'http://example.test/report', '--security-expires', expiration],
  ]) {
    const failure = await runCli(['--yes', ...invalid], '2.0.0', { interactive: false });
    expect(failure).toMatchObject({ exitCode: 1, output: expect.stringContaining('security.txt') });
  }
});

test.each(['?preview=1', '#fragment', '?', '#'])('rejects a security.txt site URL with %s', async (suffix) => {
  const result = await runCli(
    [
      '--yes',
      '--security-contact',
      'mailto:security@example.test',
      '--security-rolling',
      '6',
      '--url',
      `https://example.test/${suffix}`,
    ],
    '2.0.0',
    { interactive: false },
  );
  expect(result).toMatchObject({ exitCode: 1, output: expect.stringContaining('a query, or a fragment') });
});

test('uses the same security.txt configuration for interactive and non-interactive setup', async () => {
  const contacts = ['mailto:security@example.test', 'https://example.test/report'];
  const expiration = new Date(Date.now() + 86_400_000).toISOString();
  const prompts: PromptAdapter = {
    confirm: async ({ message }) => !message.includes('rolling'),
    text: async ({ message, validate }) => {
      const value = message.includes('contact URIs') ? contacts.join(' ') : expiration;
      expect(validate?.(value)).toBeUndefined();
      return value;
    },
    isCancel: () => false,
  };
  const args = [
    'site',
    '--name',
    'site',
    '--site-name',
    'Site',
    '--description',
    '',
    '--author',
    '',
    '--url',
    'https://example.test/',
    '--repository',
    '',
    '--no-install',
    '--no-git',
  ];
  const interactive = await runCli(args, '2.0.0', { interactive: true, prompts });
  const scripted = await runCli(
    [
      ...args,
      '--security-txt',
      '--security-contact',
      contacts[0]!,
      '--security-contact',
      contacts[1]!,
      '--security-expires',
      expiration,
    ],
    '2.0.0',
    { interactive: false },
  );
  expect(interactive).toEqual(scripted);
  expect(interactive.options?.security).toEqual({ contacts, expiration: { fixed: expiration } });
});

test('resolves the same rolling duration from scripted and interactive setup', async () => {
  const contacts = ['mailto:security@example.test'];
  const args = [
    'site',
    '--name',
    'site',
    '--site-name',
    'Site',
    '--description',
    '',
    '--author',
    '',
    '--url',
    'https://example.test/',
    '--repository',
    '',
    '--no-install',
    '--no-git',
    '--security-contact',
    contacts[0]!,
  ];
  const prompts: PromptAdapter = {
    confirm: async () => true,
    text: async ({ initialValue, validate }) => {
      expect(initialValue).toBe('6');
      expect(validate?.('1')).toContain('calendar months');
      return '6';
    },
    isCancel: () => false,
  };
  const interactive = await runCli(args, '2.0.0', { interactive: true, prompts });
  const scripted = await runCli([...args, '--security-rolling', '6'], '2.0.0', { interactive: false });
  expect(interactive).toEqual(scripted);
  expect(scripted.options?.security).toEqual({ contacts, expiration: { months: 6 } });
  for (const options of [['0'], ['1'], ['13'], ['2.5'], ['6', '--security-expires', '2028-02-01T00:00:00Z']]) {
    const invalid = await runCli([...args, '--security-rolling', ...options], '2.0.0', { interactive: false });
    expect(invalid.exitCode).toBe(1);
    expect(invalid.output).toContain('security.txt');
  }
});

test.each(['person', 'organization', 'local-business'])('accepts a %s publisher', async (publisher) => {
  const result = await runCli(['--yes', '--publisher', publisher], '2.2.0', { interactive: false });
  expect(result).toMatchObject({ exitCode: 0, options: { publisher } });
});

test('rejects unsupported publisher kinds', async () => {
  const result = await runCli(['--yes', '--publisher', 'company'], '2.2.0', { interactive: false });
  expect(result.exitCode).toBe(1);
  expect(result.output).toContain('local-business');
});

const starterReadmes = {
  default: new URL('../../../templates/default/README.md', import.meta.url),
  minimal: new URL('../starter-minimal/README.md.template', import.meta.url),
} as const;

const createStarterTemplate = async (fixture: string, starter: keyof typeof starterReadmes) => {
  const template = join(fixture, 'template');
  await mkdir(join(template, 'src', 'config'), { recursive: true });
  await mkdir(join(template, '.github'), { recursive: true });
  await writeFile(join(template, 'README.md'), await readFile(starterReadmes[starter], 'utf8'));
  await writeFile(join(template, 'package.json'), `${JSON.stringify({ name: templateTokens.packageName })}\n`);
  const cms = starter === 'default' ? `  cmsPublishMode: '${templateTokens.cmsPublishMode}',\n` : '';
  await writeFile(
    join(template, 'src', 'config', 'site.ts'),
    `export const site = {\n  name: '${templateTokens.siteName}',\n  description: '${templateTokens.description}',\n  author: '${templateTokens.author}',\n  repository: '${templateTokens.repository}',\n  kind: '${templateTokens.publisher}',\n${cms}};\n`,
  );
  await writeFile(join(template, 'astro.config.ts'), `export default { site: '${templateTokens.url}' };\n`);
  await writeFile(join(template, '.github', 'dependabot.yml'), `directory: ${templateTokens.dependabotDirectory}\n`);
  return template;
};

const scaffold = async (starter: keyof typeof starterReadmes, providerFlags: string[]) => {
  const fixture = await mkdtemp(join(tmpdir(), 'create-forge-cli-guide-'));
  fixtures.push(fixture);
  const destination = join(fixture, 'site');
  const result = await runCli(
    [destination, '--yes', '--no-install', '--no-git', '--starter', starter, ...providerFlags],
    '2.3.0',
    { interactive: false },
  );
  expect(result.exitCode).toBe(0);
  const materialized = await materializeProject(result.options!, {
    templateDirectory: await createStarterTemplate(fixture, starter),
    cwd: fixture,
    generateCi: async (config, outputRoot) => {
      await writeCi(config, outputRoot, (action) => ({ ref: `${action}@${'a'.repeat(40)}` }));
    },
  });
  return {
    readme: await readFile(join(materialized.projectRoot, 'README.md'), 'utf8'),
    output: formatCompletion(result.options!, { destination: materialized.projectRoot, cwd: fixture, color: false }),
  };
};

const githubProviderChoices = [
  ['GitHub only', []],
  ['GitHub primary with GitLab', ['--ci-providers', 'github,gitlab']],
  ['GitHub secondary to GitLab', ['--ci-providers', 'github,gitlab', '--primary-ci', 'gitlab']],
] as const;

describe.each(['default', 'minimal'] as const)('dependency graph guidance for the %s starter', (starter) => {
  test.each(githubProviderChoices)('reminds %s projects to enable the dependency graph', async (_, flags) => {
    const { readme, output } = await scaffold(starter, [...flags]);
    expect(output).toContain('Enable the GitHub dependency graph before opening your first pull request.');
    expect(output).toContain('Create missing Dependabot labels: see "Dependabot labels" in README.md.');
    expect(readme).toContain('## Dependabot labels');
    expect(readme).toContain('### GitHub dependency graph');
    for (const expected of [
      // Eligibility is separate from enablement.
      'public repositories',
      'GitHub Code Security',
      'Eligibility alone does not enable the graph',
      // The setting to change.
      '**Settings** → **Advanced Security** → **Dependency graph** → **Enable**',
      'Older versions of\n      the settings UI show **Advanced Security** as **Code security**',
      // A disabled graph is distinguishable from a vulnerability finding by the stable error prefix.
      '"Dependency review is not supported"',
      're-run the failed job',
      'high or critical',
      'Do not lower `fail-on-severity`',
    ])
      expect(readme).toContain(expected);
    expect(readme).toContain('.github/workflows/security.yml');
  });

  test('gives GitLab-only projects no GitHub dependency graph prompt or checklist item', async () => {
    const { readme, output } = await scaffold(starter, ['--ci-providers', 'gitlab']);
    expect(output).not.toMatch(/dependency graph/iu);
    expect(readme).not.toContain('### GitHub dependency graph');
    expect(readme).not.toContain('**Dependency graph**');
  });
});

import { access, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';
import { parse } from 'yaml';

import type { CiGenerationOptions } from './ci/generation-options.ts';
import { writeCi } from './ci/write.ts';
import { deploymentGuidePlaceholder } from './deployment-docs.ts';
import { dependabotLabelGuidePlaceholder } from './github-setup.ts';
import { MaterializationError, materializeProject } from './materialize';
import type { GeneratorOptions } from './options';
import { deriveScheduleMinutes } from './schedule';
import { templateTokenPrefix, templateTokens } from './template-tokens';

const rendererRollbackMessagePattern = /renderer failed.*rolled back/;
const existingDestinationMessagePattern = /already exists/;
const outsideRepositoryMessagePattern = /must be inside repository root/;
const nonEmptyDestinationMessagePattern = /is not empty\. No files were changed/;
const unsafeDestinationMessagePattern = /Unsafe destination entry/;
const interruptedRollbackMessagePattern = /interrupted.*Recovery: changes from this invocation were rolled back/is;
const recoveryMessagePattern = /Recovery:/;

const fixtures: string[] = [];
const binaryFixture = Uint8Array.from([0, 255, 12, 128, 64]);
const options: GeneratorOptions = {
  destination: 'generated-site',
  repositoryRoot: 'generated-site',
  packageName: '@example/generated-site',
  siteName: 'Generated Site',
  description: 'A generated site',
  author: 'Example Author',
  url: 'https://generated.example',
  repository: 'example/generated-site',
  install: false,
  git: false,
};

const createTemplate = async (fixture: string) => {
  const template = join(fixture, 'template');
  await mkdir(join(template, 'src', 'config'), { recursive: true });
  await mkdir(join(template, '.github', 'workflows'), { recursive: true });
  await mkdir(join(template, '.github', 'actions', 'setup-project'), { recursive: true });
  await mkdir(join(template, 'public'));
  await writeFile(
    join(template, 'README.md'),
    `# Generated site\n\n## Deployment setup\n\n${deploymentGuidePlaceholder}\n\n${dependabotLabelGuidePlaceholder}\n\n## Next\n`,
  );
  await writeFile(join(template, '.editorconfig'), 'root = true\n');
  await writeFile(join(template, '.gitignore.template'), 'node_modules\n');
  await writeFile(join(template, 'public', 'asset.bin'), binaryFixture);
  await writeFile(
    join(template, 'package.json'),
    `${JSON.stringify({ name: templateTokens.packageName, version: '9.9.9', private: false }, undefined, 2)}\n`,
  );
  await writeFile(
    join(template, 'src', 'config', 'site.ts'),
    `export const site = {\n  name: '${templateTokens.siteName}',\n  description: '${templateTokens.description}',\n  author: '${templateTokens.author}',\n  repository: '${templateTokens.repository}',\n  structuredData: { kind: '${templateTokens.publisher}' },\n  cmsPublishMode: '${templateTokens.cmsPublishMode}',\n};\n`,
  );
  await writeFile(join(template, '.github', 'actions', 'setup-project', 'action.yml'), 'existing shared fixture\n');
  await writeFile(join(template, 'site-urls.json'), '{}');
  await writeFile(join(template, '.github', 'dependabot.yml'), `directory: ${templateTokens.dependabotDirectory}\n`);
  return template;
};

const generateCi = async (config: CiGenerationOptions, outputRoot: string) => {
  const workflows = join(outputRoot, '.github', 'workflows');
  await mkdir(workflows, { recursive: true });
  for (const name of ['project', 'security', 'automation']) {
    const minute = name === 'security' ? config.securityMinute : config.automationMinute;
    await writeFile(
      join(workflows, `${config.prefix ? `${config.prefix}-` : ''}${name}.yml`),
      `directory: '${config.directory}'\ncron: '${minute} 5 * * 1'\n`,
    );
  }
};

const createFixture = async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'create-forge-materialize-'));
  fixtures.push(fixture);
  return { fixture, template: await createTemplate(fixture) };
};

afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((fixture) => rm(fixture, { recursive: true, force: true })));
});

describe('template materialization', () => {
  test.each(['generated site', 'サイト-站点', join('nested', 'generated-site')])(
    'creates missing destination %s with customized metadata',
    async (destination) => {
      const { fixture, template } = await createFixture();
      const result = await materializeProject(
        { ...options, destination, repositoryRoot: destination },
        { templateDirectory: template, generateCi, cwd: fixture },
      );
      const generated = join(fixture, destination);
      const metadata = JSON.parse(await readFile(join(generated, 'package.json'), 'utf8')) as Record<string, unknown>;
      const site = await readFile(join(generated, 'src', 'config', 'site.ts'), 'utf8');
      const securityWorkflow = await readFile(join(generated, '.github', 'workflows', 'security.yml'), 'utf8');
      const automationWorkflow = await readFile(join(generated, '.github', 'workflows', 'automation.yml'), 'utf8');
      const scheduleMinutes = deriveScheduleMinutes(options.packageName);

      expect(result.destination).toBe(generated);
      expect(metadata).toMatchObject({ name: options.packageName, version: '0.0.0', private: true });
      expect(site).toContain("kind: 'organization'");
      expect(site).toContain("name: 'Generated Site'");
      expect(site).toContain("repository: 'example/generated-site'");
      expect(securityWorkflow).toContain(`cron: '${scheduleMinutes.security} 5 * * 1'`);
      expect(automationWorkflow).toContain(`cron: '${scheduleMinutes.automation} 5 * * 1'`);
      expect(`${securityWorkflow}${automationWorkflow}`).not.toContain(templateTokenPrefix);
      await expect(access(join(generated, '.editorconfig'))).resolves.toBeUndefined();
      await expect(readFile(join(generated, '.gitignore'), 'utf8')).resolves.toBe('node_modules\n');
      await expect(access(join(generated, '.gitignore.template'))).rejects.toMatchObject({ code: 'ENOENT' });
      expect(await readFile(join(generated, 'public', 'asset.bin'))).toEqual(Buffer.from(binaryFixture));
    },
  );

  test('derives reproducible, distinct schedule minutes from the package name', () => {
    const first = deriveScheduleMinutes(options.packageName);
    const second = deriveScheduleMinutes(options.packageName);

    expect(first).toEqual(second);
    expect(first.security).toBeGreaterThanOrEqual(1);
    expect(first.security).toBeLessThanOrEqual(59);
    expect(first.automation).toBeGreaterThanOrEqual(1);
    expect(first.automation).toBeLessThanOrEqual(59);
    expect(first.security).not.toBe(first.automation);
  });

  test('creates a nested project while preserving unrelated repository content', async () => {
    const { fixture, template } = await createFixture();
    await writeFile(join(fixture, 'README.md'), 'Existing repository documentation.\n');

    const result = await materializeProject(
      { ...options, destination: 'website', repositoryRoot: '.' },
      { templateDirectory: template, generateCi, cwd: fixture },
    );

    expect(result).toMatchObject({
      projectRoot: join(fixture, 'website'),
      repositoryRoot: fixture,
    });
    await expect(readFile(join(fixture, 'README.md'), 'utf8')).resolves.toBe('Existing repository documentation.\n');
    await expect(access(join(fixture, 'website', 'package.json'))).resolves.toBeUndefined();
    await expect(access(join(fixture, 'website', '.github'))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(readFile(join(fixture, '.github', 'workflows', 'website-project.yml'), 'utf8')).resolves.toContain(
      "directory: 'website'",
    );
    await expect(
      readFile(join(fixture, '.github', 'actions', 'setup-project', 'action.yml'), 'utf8'),
    ).resolves.toContain('existing shared fixture');
    await expect(readFile(join(fixture, '.github', 'dependabot.yml'), 'utf8')).resolves.toContain(
      'directory: /website',
    );
  });

  test('keeps existing workflows when namespacing a nested project', async () => {
    const { fixture, template } = await createFixture();
    await mkdir(join(fixture, '.github', 'workflows'), { recursive: true });
    await writeFile(join(fixture, '.github', 'workflows', 'project.yml'), 'existing pipeline\n');
    await materializeProject(
      { ...options, destination: 'website', repositoryRoot: '.' },
      { templateDirectory: template, generateCi, cwd: fixture },
    );
    await expect(readFile(join(fixture, '.github', 'workflows', 'project.yml'), 'utf8')).resolves.toBe(
      'existing pipeline\n',
    );
    for (const name of ['project', 'security', 'automation']) {
      await expect(access(join(fixture, '.github', 'workflows', `website-${name}.yml`))).resolves.toBeUndefined();
    }
  });

  test('preserves shared configuration and reports skipped files', async () => {
    const { fixture, template } = await createFixture();
    const shared = join(fixture, '.github', 'dependabot.yml');
    await mkdir(join(fixture, '.github'), { recursive: true });
    await writeFile(shared, 'existing updates\n');
    const result = await materializeProject(
      { ...options, destination: 'website', repositoryRoot: '.' },
      { templateDirectory: template, generateCi, cwd: fixture },
    );
    expect(result.skippedConfiguration).toContain('.github/dependabot.yml');
    expect(await readFile(shared, 'utf8')).toBe('existing updates\n');
    expect(await readFile(join(fixture, '.github/workflows/website-project.yml'), 'utf8')).toContain(
      "directory: 'website'",
    );
  });

  test('rolls back copied sources when CI generation fails', async () => {
    const { fixture, template } = await createFixture();
    await expect(
      materializeProject(options, {
        templateDirectory: template,
        cwd: fixture,
        generateCi: async () => {
          throw new Error('renderer failed');
        },
      }),
    ).rejects.toThrow(rendererRollbackMessagePattern);
    await expect(access(join(fixture, options.destination))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  test('uses an explicit workflow prefix and rejects a collision before copying', async () => {
    const { fixture, template } = await createFixture();
    await mkdir(join(fixture, '.github', 'workflows'), { recursive: true });
    const workflow = join(fixture, '.github', 'workflows', 'site-project.yml');
    await writeFile(workflow, 'keep me\n');
    await expect(
      materializeProject(
        { ...options, destination: 'website', repositoryRoot: '.', ciPrefix: 'site' },
        { templateDirectory: template, generateCi, cwd: fixture },
      ),
    ).rejects.toThrow(existingDestinationMessagePattern);
    await expect(readFile(workflow, 'utf8')).resolves.toBe('keep me\n');
    await expect(access(join(fixture, 'website'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  test('rejects a project root outside its repository root', async () => {
    const { fixture, template } = await createFixture();
    await expect(
      materializeProject(
        { ...options, destination: 'website', repositoryRoot: 'repository' },
        { templateDirectory: template, generateCi, cwd: fixture },
      ),
    ).rejects.toThrow(outsideRepositoryMessagePattern);
  });

  test('escapes generated TypeScript strings while preserving template formatting', async () => {
    const { fixture, template } = await createFixture();
    await materializeProject(
      { ...options, author: "O'Reilly \\ Studio" },
      { templateDirectory: template, generateCi, cwd: fixture },
    );

    const site = await readFile(join(fixture, options.destination, 'src', 'config', 'site.ts'), 'utf8');
    expect(site).toContain("author: 'O\\'Reilly \\\\ Studio'");
  });

  test('uses an existing empty destination', async () => {
    const { fixture, template } = await createFixture();
    const destination = join(fixture, options.destination);
    await mkdir(destination);
    await expect(
      materializeProject(options, { templateDirectory: template, generateCi, cwd: fixture }),
    ).resolves.toMatchObject({
      destination,
    });
  });

  test('does not touch a non-empty destination without confirmation', async () => {
    const { fixture, template } = await createFixture();
    const destination = join(fixture, options.destination);
    await mkdir(destination);
    await writeFile(join(destination, 'existing.txt'), 'keep me');

    await expect(
      materializeProject(options, { templateDirectory: template, generateCi, cwd: fixture }),
    ).rejects.toThrow(nonEmptyDestinationMessagePattern);
    await expect(readFile(join(destination, 'existing.txt'), 'utf8')).resolves.toBe('keep me');
  });

  test('preserves unrelated files after explicit conflict confirmation', async () => {
    const { fixture, template } = await createFixture();
    const destination = join(fixture, options.destination);
    await mkdir(destination);
    await writeFile(join(destination, 'existing.txt'), 'keep me');

    await materializeProject(options, {
      templateDirectory: template,
      generateCi,
      cwd: fixture,
      confirmOverwrite: async () => true,
    });
    await expect(readFile(join(destination, 'existing.txt'), 'utf8')).resolves.toBe('keep me');
  });

  test('rejects a symbolic-link collision without changing its target', async () => {
    const { fixture, template } = await createFixture();
    const destination = join(fixture, options.destination);
    const external = join(fixture, 'external');
    await mkdir(destination);
    await mkdir(external);
    await writeFile(join(external, 'site.ts'), 'external contents');
    await symlink(external, join(destination, 'src'));

    await expect(
      materializeProject(options, {
        templateDirectory: template,
        generateCi,
        cwd: fixture,
        confirmOverwrite: async () => true,
      }),
    ).rejects.toThrow(unsafeDestinationMessagePattern);
    await expect(readFile(join(external, 'site.ts'), 'utf8')).resolves.toBe('external contents');
  });

  test.each(['../outside', 'nested/../outside'])('rejects traversal destination %s', async (destination) => {
    const { fixture, template } = await createFixture();
    await expect(
      materializeProject({ ...options, destination }, { templateDirectory: template, generateCi, cwd: fixture }),
    ).rejects.toThrow(MaterializationError);
    await expect(access(join(fixture, 'outside'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  test('rolls back created files and reports recovery after interruption', async () => {
    const { fixture, template } = await createFixture();
    const controller = new AbortController();
    await expect(
      materializeProject(options, {
        templateDirectory: template,
        generateCi,
        cwd: fixture,
        signal: controller.signal,
        onFileCopied: () => controller.abort(),
      }),
    ).rejects.toThrow(interruptedRollbackMessagePattern);
    await expect(access(join(fixture, options.destination))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  test('restores overwritten files when customization fails', async () => {
    const { fixture, template } = await createFixture();
    const destination = join(fixture, options.destination);
    await mkdir(destination);
    await writeFile(join(destination, 'package.json'), 'original contents');
    await writeFile(join(template, 'src', 'config', 'site.ts'), 'missing required tokens');

    await expect(
      materializeProject(options, {
        templateDirectory: template,
        generateCi,
        cwd: fixture,
        confirmOverwrite: async () => true,
      }),
    ).rejects.toThrow(recoveryMessagePattern);
    await expect(readFile(join(destination, 'package.json'), 'utf8')).resolves.toBe('original contents');
  });
});

test('orders the main URL first for local builds and preserves a production URL for external hosting', async () => {
  const { fixture, template } = await createFixture();
  const context = { cwd: fixture, templateDirectory: template, generateCi };
  const stage = {
    name: 'staging',
    sourceBranch: 'dev',
    target: 'gitlab-pages' as const,
    pathPrefix: 'stage',
    url: 'https://pages.example/actual/stage',
  };
  const live = {
    name: 'live',
    sourceBranch: 'main',
    target: 'gitlab-pages' as const,
    url: 'https://pages.example/actual',
  };
  await materializeProject(
    { ...options, ciProviders: ['gitlab'], primaryCi: 'gitlab', deployments: [stage, live] },
    context,
  );
  const urls = JSON.parse(await readFile(join(fixture, options.destination, 'site-urls.json'), 'utf8'));
  expect(Object.keys(urls)).toEqual(['live', 'staging']);
  expect(urls).toEqual({ live: live.url, staging: stage.url });
  await materializeProject(
    { ...options, destination: 'external', repositoryRoot: 'external', deployments: [] },
    context,
  );
  expect(JSON.parse(await readFile(join(fixture, 'external', 'site-urls.json'), 'utf8'))).toEqual({
    production: options.url,
  });
});

test.each(['github', 'gitlab'] as const)('bootstraps nested %s deployments as consumer-owned YAML', async (primary) => {
  const { fixture, template } = await createFixture();
  await mkdir(join(fixture, 'existing'), { recursive: true });
  await writeFile(join(fixture, 'existing', 'keep.txt'), 'preserve me');
  const deployment = {
    name: 'staging',
    sourceBranch: 'dev',
    target: primary === 'github' ? ('github-pages' as const) : ('gitlab-pages' as const),
    url: 'https://staging.example.com',
  };
  const root = join(fixture, 'existing');
  await materializeProject(
    {
      ...options,
      destination: join('existing', 'site'),
      repositoryRoot: 'existing',
      ciProviders: ['github', 'gitlab'],
      primaryCi: primary,
      deployments: [deployment],
    },
    {
      cwd: fixture,
      templateDirectory: template,
      generateCi: async (config, destination) => {
        await writeCi(config, destination, (action) => ({ ref: `${action}@${'a'.repeat(40)}` }));
      },
    },
  );
  expect(await readFile(join(root, 'keep.txt'), 'utf8')).toBe('preserve me');
  const github = parse(await readFile(join(root, '.github/workflows/site-project.yml'), 'utf8'));
  const gitlab = parse(await readFile(join(root, '.gitlab/ci/site.yml'), 'utf8'));
  expect((primary === 'github' ? github.jobs : gitlab).deploy.environment.name).toBe('staging');
  expect(primary === 'github' ? gitlab : github.jobs).not.toHaveProperty('deploy');
  expect(await readFile(join(root, 'site/site-urls.json'), 'utf8')).toContain('https://staging.example.com');
  await expect(access(join(root, 'site/.forge/config.json'))).rejects.toHaveProperty('code', 'ENOENT');
});

test.each([
  [['github'], true],
  [['github', 'gitlab'], true],
  [['gitlab'], false],
] as const)('documents Dependabot label setup for %j: %s', async (ciProviders, documented) => {
  const { fixture, template } = await createFixture();
  await materializeProject(
    { ...options, ciProviders: [...ciProviders] },
    { cwd: fixture, templateDirectory: template, generateCi },
  );
  const readme = await readFile(join(fixture, options.destination, 'README.md'), 'utf8');
  expect(readme).not.toContain(dependabotLabelGuidePlaceholder);
  expect(readme.includes('## Dependabot labels')).toBe(documented);
  expect(readme.includes('gh label')).toBe(documented);
  expect(readme).not.toMatch(/\n{3}/u);
});

test('rejects an invalid programmatic deployment before creating a destination', async () => {
  const { fixture, template } = await createFixture();
  await expect(
    materializeProject(
      { ...options, deployments: [{ name: 'production', sourceBranch: 'main*', target: 'github-pages' }] },
      { cwd: fixture, templateDirectory: template, generateCi },
    ),
  ).rejects.toThrow('Invalid deployment');
  await expect(access(join(fixture, options.destination))).rejects.toHaveProperty('code', 'ENOENT');
});

test.each(['?preview=1', '#fragment'])('rejects a programmatic security.txt deployment URL with %s', async (suffix) => {
  const { fixture, template } = await createFixture();
  await expect(
    materializeProject(
      {
        ...options,
        deployments: [
          { name: 'production', sourceBranch: 'main', target: 'github-pages', url: `https://example.test/${suffix}` },
        ],
        security: { contacts: ['mailto:security@example.test'], expiration: { months: 6 } },
      },
      { cwd: fixture, templateDirectory: template, generateCi },
    ),
  ).rejects.toThrow('a query, or a fragment');
  await expect(access(join(fixture, options.destination))).rejects.toHaveProperty('code', 'ENOENT');
});

test('resolves Cloudflare in the site lockfile without copying a tools package', async () => {
  const { fixture, template } = await createFixture();
  const defaults = join(fixture, 'cloudflare');
  await mkdir(defaults);
  await writeFile(join(defaults, 'package.json'), JSON.stringify({ devDependencies: { wrangler: '^4.150.0' } }));
  const deployment = {
    name: 'production',
    sourceBranch: 'main',
    target: 'cloudflare-pages' as const,
    project: 'example',
    url: 'https://example.com',
  };
  const commands: Array<{ executable: string; arguments: readonly string[]; cwd: string }> = [];
  await materializeProject(
    { ...options, deployments: [deployment] },
    {
      cwd: fixture,
      templateDirectory: template,
      generateCi,
      execute: async (command) => {
        commands.push(command);
      },
    },
  );
  const destination = join(fixture, options.destination);
  expect(JSON.parse(await readFile(join(destination, 'package.json'), 'utf8'))).toHaveProperty(
    'devDependencies.wrangler',
    '^4.150.0',
  );
  expect(commands).toEqual([
    {
      executable: 'npm',
      arguments: [
        'install',
        '--package-lock-only',
        '--package-lock=true',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--workspaces=false',
      ],
      cwd: destination,
    },
  ]);
  await expect(access(join(destination, 'tools'))).rejects.toHaveProperty('code', 'ENOENT');
});

test('rolls back existing files when Cloudflare dependency resolution fails', async () => {
  const { fixture, template } = await createFixture();
  await mkdir(join(fixture, 'cloudflare'));
  await writeFile(
    join(fixture, 'cloudflare/package.json'),
    JSON.stringify({ devDependencies: { wrangler: '^4.150.0' } }),
  );
  const destination = join(fixture, options.destination);
  await mkdir(destination);
  await writeFile(join(destination, 'package.json'), 'existing package');
  await expect(
    materializeProject(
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
      {
        cwd: fixture,
        templateDirectory: template,
        generateCi,
        confirmOverwrite: async () => true,
        execute: async () => {
          throw new Error('network failure');
        },
      },
    ),
  ).rejects.toThrow('Cloudflare dependency resolution failed');
  expect(await readFile(join(destination, 'package.json'), 'utf8')).toBe('existing package');
  await expect(access(join(destination, 'package-lock.json'))).rejects.toHaveProperty('code', 'ENOENT');
});

test('bundled source template materializes without a shipped lock and validates identity', async () => {
  const { fixture, template } = await createFixture();
  await rm(join(template, 'package-lock.json'), { force: true });
  const result = await materializeProject(options, { templateDirectory: template, generateCi, cwd: fixture });
  const manifest = JSON.parse(await readFile(join(result.projectRoot, 'package.json'), 'utf8'));
  expect(manifest).toMatchObject({ name: options.packageName, version: '0.0.0', private: true });
  await expect(access(join(result.projectRoot, 'package-lock.json'))).rejects.toMatchObject({ code: 'ENOENT' });
});

test.each([false, true])('restores Cloudflare lock after later failure (existing=%s)', async (existing) => {
  const { fixture, template } = await createFixture();
  await mkdir(join(fixture, 'cloudflare'));
  await writeFile(
    join(fixture, 'cloudflare/package.json'),
    JSON.stringify({ devDependencies: { wrangler: '^4.150.0' } }),
  );
  const destination = join(fixture, options.destination);
  const lock = join(destination, 'package-lock.json');
  if (existing) {
    await mkdir(destination);
    await writeFile(lock, 'original lock');
  }
  await expect(
    materializeProject(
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
      {
        cwd: fixture,
        templateDirectory: template,
        confirmOverwrite: async () => true,
        execute: async () => {
          await writeFile(lock, 'resolved lock');
        },
        generateCi: async () => {
          throw new Error('renderer failed');
        },
      },
    ),
  ).rejects.toThrow(rendererRollbackMessagePattern);
  const recovered = await readFile(lock, 'utf8').catch((error) => error.code);
  expect(recovered).toBe(existing ? 'original lock' : 'ENOENT');
});

test.each(['symlink', 'directory'])(
  'rejects unsafe Cloudflare lock destination (%s) before resolution',
  async (kind) => {
    const { fixture, template } = await createFixture();
    await mkdir(join(fixture, 'cloudflare'));
    await writeFile(
      join(fixture, 'cloudflare/package.json'),
      JSON.stringify({ devDependencies: { wrangler: '^4.150.0' } }),
    );
    const destination = join(fixture, options.destination);
    await mkdir(destination);
    const sentinel = join(fixture, 'sentinel');
    await writeFile(sentinel, 'preserve');
    const lock = join(destination, 'package-lock.json');
    if (kind === 'symlink') await symlink(sentinel, lock);
    else await mkdir(lock);
    let resolved = false;
    await expect(
      materializeProject(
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
        {
          cwd: fixture,
          templateDirectory: template,
          confirmOverwrite: async () => true,
          generateCi,
          execute: async () => {
            resolved = true;
          },
        },
      ),
    ).rejects.toThrow(unsafeDestinationMessagePattern);
    expect(resolved).toBe(false);
    expect(await readFile(sentinel, 'utf8')).toBe('preserve');
    await expect(access(lock)).resolves.toBeUndefined();
  },
);

test.each([
  ['symlink', false],
  ['directory', false],
  ['symlink', true],
  ['directory', true],
] as const)('rejects unsafe ordinary lock destination (%s, install=%s) before resolution', async (kind, install) => {
  const { fixture, template } = await createFixture();
  const destination = join(fixture, options.destination);
  await mkdir(destination);
  const sentinel = join(fixture, 'sentinel');
  await writeFile(sentinel, 'preserve');
  const lock = join(destination, 'package-lock.json');
  if (kind === 'symlink') await symlink(sentinel, lock);
  else await mkdir(lock);
  let resolved = false;
  await expect(
    materializeProject(
      { ...options, install },
      {
        cwd: fixture,
        templateDirectory: template,
        confirmOverwrite: async () => true,
        generateCi,
        execute: async () => {
          resolved = true;
        },
      },
    ),
  ).rejects.toThrow(unsafeDestinationMessagePattern);
  expect(resolved).toBe(false);
  expect(await readFile(sentinel, 'utf8')).toBe('preserve');
  await expect(access(lock)).resolves.toBeUndefined();
});

test.each([false, true])('preserves an ordinary existing regular lock (install=%s)', async (install) => {
  const { fixture, template } = await createFixture();
  const destination = join(fixture, options.destination);
  await mkdir(destination);
  const lock = join(destination, 'package-lock.json');
  await writeFile(lock, 'existing lock');
  await materializeProject(
    { ...options, install },
    { cwd: fixture, templateDirectory: template, confirmOverwrite: async () => true, generateCi },
  );
  expect(await readFile(lock, 'utf8')).toBe('existing lock');
});

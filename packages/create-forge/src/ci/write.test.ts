import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { format } from 'oxfmt';
import { expect, test } from 'vitest';
import { parse } from 'yaml';

import { generationOptionsSchema } from './generation-options.ts';
import { writeCi } from './write.ts';

const config = generationOptionsSchema.parse({
  directory: 'site',
  repositoryRoot: '..',
  prefix: 'site',
  providers: ['github', 'gitlab'],
  primary: 'github',
  securityMinute: 17,
  automationMinute: 43,
});
test('writes validated consumer YAML from ephemeral options and immutable pins', async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-ci-write-'));
  try {
    const files = await writeCi(config, root, (action) => ({ ref: `${action}@${'a'.repeat(40)}`, version: 'v1' }));
    expect(Object.keys(files)).toEqual([
      '.github/workflows/site-project.yml',
      '.github/workflows/site-security.yml',
      '.github/workflows/site-automation.yml',
      '.gitlab/ci/site.yml',
    ]);
    for (const [path, content] of Object.entries(files)) {
      expect(content).toContain('You own this');
      const formatted = await format(path, content, { singleQuote: true, printWidth: 120 });
      expect(formatted.errors).toEqual([]);
      expect(content).toBe(formatted.code);
    }
    expect(await readFile(join(root, '.github/workflows/site-project.yml'), 'utf8')).toContain('# v1');
    expect(await readFile(join(root, '.gitlab/ci/site.yml'), 'utf8')).toContain("cd 'site'");
    await expect(writeCi(config, root, (action) => ({ ref: `${action}@main` }))).rejects.toThrow(
      'Invalid string: must match pattern',
    );
    const gitlab = await writeCi({ ...config, providers: ['gitlab'], primary: 'gitlab' }, root, () => {
      throw new Error('GitLab does not need action pins');
    });
    expect(Object.keys(gitlab)).toEqual(['.gitlab/ci/site.yml']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('keeps staging flags as strings in both providers’ generated YAML', async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-ci-deploy-'));
  try {
    for (const primary of ['github', 'gitlab'] as const) {
      const files = await writeCi(
        { ...config, primary, deployments: [{ name: 'staging', sourceBranch: 'dev', target: `${primary}-pages` }] },
        root,
        (action) => ({ ref: `${action}@${'a'.repeat(40)}` }),
      );
      const variables =
        primary === 'github'
          ? parse(files['.github/workflows/site-project.yml']!).jobs['package-staging'].env
          : parse(files['.gitlab/ci/site.yml']!)['package-staging'].variables;
      expect(variables).toMatchObject({ FORGE_INDEXABLE: 'false', FORGE_CMS: 'false' });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('writes a push-only sync workflow for opted-in destinations', async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-ci-sync-'));
  try {
    const files = await writeCi(
      {
        ...config,
        deployments: [
          {
            name: 'preview',
            sourceBranch: 'main',
            target: 'cloudflare-pages',
            project: 'preview',
            url: 'https://preview.example.org',
          },
          { name: 'production', sourceBranch: '!release/v+1', target: 'github-pages', url: 'https://example.org' },
          {
            name: 'staging',
            sourceBranch: "dev/it's#1",
            target: 'cloudflare-pages',
            project: 'stage',
            url: 'https://stage.example.org',
            syncBranch: true,
          },
        ],
      },
      root,
      (action) => ({ ref: `${action}@${'a'.repeat(40)}` }),
    );
    const workflow = parse(files['.github/workflows/site-sync.yml']!);
    expect(workflow.on).toEqual({ push: { branches: ['\\!release/v\\+1'] } });
    expect(workflow.permissions).toEqual({});
    const job = workflow.jobs.sync;
    expect(job.permissions).toEqual({ contents: 'read', 'pull-requests': 'write' });
    expect(job.strategy.matrix.target).toEqual(["dev/it's#1"]);
    expect(job.steps).toHaveLength(1);
    expect(job.steps[0].env).toEqual({ GH_TOKEN: '${{ github.token }}', TARGET: '${{ matrix.target }}' });
    expect(job.steps[0].run).toContain('ahead_by');
    expect(job.steps[0].run).toContain('state=open');
    expect(job.steps[0].run).toContain('head="$GITHUB_REF_NAME"');
    expect(job.steps[0].run).toContain('base="$TARGET"');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

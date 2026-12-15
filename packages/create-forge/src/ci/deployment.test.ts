import { expect, test } from 'vitest';

import { resolveDeployments } from './deployment.ts';

const invalidDeploymentMessagePattern = /deployment|Deployment|Invalid|Unrecognized/i;

test('defaults to a native production deployment only when primary CI exists', () => {
  expect(resolveDeployments(undefined, 'github')).toEqual([
    { name: 'production', sourceBranch: 'main', target: 'github-pages', indexable: true, cms: true },
  ]);
  expect(resolveDeployments(undefined, 'gitlab')).toEqual([
    { name: 'production', sourceBranch: 'main', target: 'gitlab-pages', indexable: true, cms: true },
  ]);
  expect(resolveDeployments(undefined, undefined)).toEqual([]);
  expect(resolveDeployments([], 'github')).toEqual([]);
});

test('keeps environment, branch and public URL independent', () => {
  const deployment = {
    name: 'staging',
    sourceBranch: 'release/site',
    target: 'gitlab-pages',
    url: 'https://example.com/site',
  };
  expect(resolveDeployments([deployment], 'gitlab')).toEqual([{ ...deployment, indexable: false, cms: false }]);
});

test('rejects unsupported targets, duplicates and incompatible primary CI', () => {
  const deployment = { name: 'production', sourceBranch: 'main', target: 'github-pages' };
  for (const [input, primary] of [
    [[deployment, deployment], 'github'],
    [[deployment], 'gitlab'],
    [[deployment], undefined],
    [[{ ...deployment, target: 'cloudflare-pages', project: 'website' }], 'github'],
    [[{ ...deployment, secret: 'no-secret-inputs' }], 'github'],
  ] as const)
    expect(() => resolveDeployments([...input], primary)).toThrow(invalidDeploymentMessagePattern);
});

test('rejects invalid refs, expressions and URLs at the input boundary', () => {
  const deployment = { name: 'production', sourceBranch: 'main', target: 'github-pages' };
  for (const sourceBranch of [
    '',
    '-main',
    'refs/heads/main',
    'feature..main',
    'main.lock',
    'main/',
    'feature//site',
    'main@{x}',
    'main*',
    'main\n',
    '${{ secrets.TOKEN }}',
    '.hidden',
    'dev/.hidden',
    'dev.lock/site',
  ])
    expect(() => resolveDeployments([{ ...deployment, sourceBranch }], 'github')).toThrow(
      invalidDeploymentMessagePattern,
    );
  for (const url of [
    'https://example.com/$TOKEN',
    'https://example.com/foo\nbar',
    'file:///tmp/site',
    'https://user:password@example.com',
    'https://example.com/${{secrets.TOKEN}}',
  ])
    expect(() => resolveDeployments([{ ...deployment, url }], 'github')).toThrow(invalidDeploymentMessagePattern);
});

test('supports a configured Cloudflare project from either primary CI', () => {
  const deployment = {
    name: 'production',
    sourceBranch: 'main',
    target: 'cloudflare-pages',
    project: 'example-site',
    url: 'https://example.com',
  };
  for (const primary of ['github', 'gitlab'] as const)
    expect(resolveDeployments([deployment], primary)).toEqual([{ ...deployment, indexable: true, cms: true }]);
  for (const invalid of [
    { ...deployment, project: '' },
    { ...deployment, project: '--option' },
    { ...deployment, url: undefined },
    { ...deployment, token: 'not-a-bootstrap-option' },
  ])
    expect(() => resolveDeployments([invalid], 'github')).toThrow(invalidDeploymentMessagePattern);
  expect(() => resolveDeployments([deployment], undefined)).toThrow(invalidDeploymentMessagePattern);
});

test('accepts an explicit persistent GitLab Pages prefix with its public URL', () => {
  const deployment = {
    name: 'staging',
    sourceBranch: 'dev',
    target: 'gitlab-pages',
    pathPrefix: 'staging',
    url: 'https://example.gitlab.io/site/staging/',
  };
  expect(resolveDeployments([deployment], 'gitlab')).toEqual([{ ...deployment, indexable: false, cms: false }]);
  for (const pathPrefix of ['', 'Staging', '.stage', 'stage.', 'a/b', '$BRANCH', 'a'.repeat(64)])
    expect(() => resolveDeployments([{ ...deployment, pathPrefix }], 'gitlab')).toThrow(
      invalidDeploymentMessagePattern,
    );
  expect(() => resolveDeployments([{ ...deployment, url: undefined }], 'gitlab')).toThrow(
    invalidDeploymentMessagePattern,
  );
  expect(() => resolveDeployments([{ ...deployment, url: 'https://example.gitlab.io/site/' }], 'gitlab')).toThrow(
    invalidDeploymentMessagePattern,
  );
});

test('reports malformed prefixed Pages URLs as deployment validation errors', () => {
  expect(() =>
    resolveDeployments(
      [{ name: 'staging', sourceBranch: 'dev', target: 'gitlab-pages', pathPrefix: 'staging', url: 'not-a-url' }],
      'gitlab',
    ),
  ).toThrow(invalidDeploymentMessagePattern);
});

test('accepts separate branch environments and rejects destination collisions', () => {
  const production = {
    name: 'production',
    sourceBranch: 'main',
    target: 'cloudflare-pages',
    project: 'production-site',
    url: 'https://example.com',
  };
  const staging = {
    ...production,
    name: 'staging',
    sourceBranch: 'dev',
    project: 'staging-site',
    url: 'https://staging.example.com',
  };
  expect(resolveDeployments([production, staging], 'github')).toEqual([
    { ...production, indexable: true, cms: true },
    { ...staging, indexable: false, cms: false },
  ]);
  for (const invalid of [
    { ...staging, name: 'production' },
    { ...staging, sourceBranch: 'main' },
    { ...staging, project: 'production-site' },
    { ...staging, url: undefined },
  ])
    expect(() => resolveDeployments([production, invalid], 'github')).toThrow(invalidDeploymentMessagePattern);
});

test('prefers named production over main and honors independent overrides', () => {
  const live = { name: 'production', sourceBranch: 'release', target: 'github-pages', url: 'https://example.com' };
  const preview = {
    name: 'preview',
    sourceBranch: 'main',
    target: 'cloudflare-pages',
    project: 'preview',
    url: 'https://preview.example.com',
  };
  expect(resolveDeployments([preview, live], 'github')).toEqual([
    { ...preview, indexable: false, cms: false },
    { ...live, indexable: true, cms: true },
  ]);
  expect(resolveDeployments([preview], 'github')).toEqual([{ ...preview, indexable: true, cms: true }]);
  expect(
    resolveDeployments(
      [
        { ...preview, cms: true },
        { ...live, indexable: false },
      ],
      'github',
    ),
  ).toEqual([
    { ...preview, indexable: false, cms: true },
    { ...live, indexable: false, cms: true },
  ]);
});

test('accepts header secret references and only syncs from a distinct GitHub production branch', () => {
  const live = {
    name: 'live',
    sourceBranch: 'main',
    target: 'cloudflare-pages',
    project: 'live',
    url: 'https://example.com',
  };
  const preview = {
    ...live,
    name: 'preview',
    sourceBranch: 'dev',
    project: 'preview',
    syncBranch: true,
    smokeHeaders: { 'CF-Access-Client-Id': 'CF_CLIENT_ID' },
  };
  expect(resolveDeployments([preview, live], 'github')[0]).toMatchObject(preview);
  expect(() => resolveDeployments([preview], 'github')).toThrow('syncBranch');
  expect(() => resolveDeployments([{ ...live, syncBranch: true }], 'github')).toThrow('syncBranch');
  expect(() => resolveDeployments([live, preview], 'gitlab')).toThrow('syncBranch');
  for (const smokeHeaders of [
    { 'Bad:Header': 'TOKEN' },
    { Host: 'TOKEN' },
    { 'Proxy-Authorization': 'TOKEN' },
    { 'X-Key': 'literal value' },
    { 'X-Key': 'GITHUB_TOKEN' },
    { 'X-Key': 'TOKEN', 'x-key': 'OTHER' },
  ])
    expect(() => resolveDeployments([{ ...live, smokeHeaders }], 'github')).toThrow(invalidDeploymentMessagePattern);
});

test('GitHub rejects case collisions with main and other deployment branches', () => {
  const stage = {
    name: 'stage',
    sourceBranch: 'Dev',
    target: 'cloudflare-pages',
    project: 'stage',
    url: 'https://stage.example.com',
  };
  const live = { ...stage, name: 'production', sourceBranch: 'dev', project: 'live', url: 'https://example.com' };
  expect(() => resolveDeployments([{ ...stage, sourceBranch: 'Main' }], 'github')).toThrow('case');
  expect(() => resolveDeployments([stage, live], 'github')).toThrow('case');
  expect(resolveDeployments([stage, live], 'gitlab')).toHaveLength(2);
});

test('requires HTTPS only for explicit URLs with smoke credentials', () => {
  const site = { name: 'stage', sourceBranch: 'dev', target: 'github-pages', url: 'http://stage.example.com' };
  expect(resolveDeployments([site], 'github')).toHaveLength(1);
  expect(() => resolveDeployments([{ ...site, smokeHeaders: { Authorization: 'TOKEN' } }], 'github')).toThrow('HTTPS');
});

test('GitLab rejects predefined variables as gate credentials', () => {
  const site = {
    name: 'stage',
    sourceBranch: 'dev',
    target: 'gitlab-pages',
    smokeHeaders: { Authorization: 'CI_JOB_TOKEN' },
  };
  expect(() => resolveDeployments([site], 'gitlab')).toThrow('CI_');
});

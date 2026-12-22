import { expect, test } from 'vitest';

import {
  requirePublishedPredecessor,
  matchesEngineUpgrade,
  requiresManualBaseline,
  selectAutomaticRelease,
} from './select-automatic-release.ts';

const input = {
  repository: 'rm-industries/forge',
  appLogin: 'forge-updates[bot]',
  sha: 'a'.repeat(40),
  pullRequest: {
    merged: true,
    merge_commit_sha: 'a'.repeat(40),
    user: { login: 'forge-updates[bot]' },
    base: { ref: 'main', repo: { full_name: 'rm-industries/forge' } },
    head: { ref: 'automation/peer--sveltia-cms', repo: { full_name: 'rm-industries/forge' } },
  },
  files: [
    'package.json',
    'package-lock.json',
    'packages/content-model/package.json',
    'packages/content-model/CHANGELOG.md',
  ],
  versions: {
    'content-model': { previous: '1.1.5', current: '1.1.6' },
    'create-forge': { previous: '1.0.3', current: '1.0.3' },
  },
};

test('selects only a stable patch from the configured App compatibility PR', () => {
  expect(selectAutomaticRelease(input)).toBe('content-model');
  for (const current of ['1.1.5', '1.1.7', '1.2.0', '2.0.0', '1.1.6-rc.1']) {
    expect(
      selectAutomaticRelease({
        ...input,
        versions: { ...input.versions, 'content-model': { previous: '1.1.5', current } },
      }),
    ).toBeUndefined();
  }
});
test('rejects unmerged, foreign, untrusted or source-changing PRs', () => {
  for (const pullRequest of [
    { ...input.pullRequest, merged: false },
    { ...input.pullRequest, merge_commit_sha: 'b'.repeat(40) },
    { ...input.pullRequest, user: { login: 'dependabot[bot]' } },
    { ...input.pullRequest, head: { ...input.pullRequest.head, repo: { full_name: 'fork/forge' } } },
    { ...input.pullRequest, base: { ...input.pullRequest.base, ref: 'other' } },
    { ...input.pullRequest, head: { ...input.pullRequest.head, ref: 'arbitrary-branch' } },
  ])
    expect(selectAutomaticRelease({ ...input, pullRequest })).toBeUndefined();
  expect(
    selectAutomaticRelease({ ...input, files: [...input.files, 'packages/content-model/src/index.ts'] }),
  ).toBeUndefined();
  expect(() => selectAutomaticRelease({ ...input, sha: 'main' })).toThrow('full SHA');
});
test('does not publish a generator from the obsolete synchronization release intent', () => {
  expect(
    selectAutomaticRelease({
      ...input,
      pullRequest: {
        ...input.pullRequest,
        head: { ...input.pullRequest.head, ref: 'automation/template-content-model' },
      },
      files: [
        'package-lock.json',
        'packages/create-forge/package.json',
        'packages/create-forge/CHANGELOG.md',
        'templates/default/package.json',
        'templates/default/package-lock.json',
      ],
      versions: { ...input.versions, 'create-forge': { previous: '1.0.3', current: '1.0.4' } },
    }),
  ).toBeUndefined();
});
test('keeps prerelease template dependencies out of automatic generator publication', () => {
  expect(
    selectAutomaticRelease({
      ...input,
      pullRequest: {
        ...input.pullRequest,
        head: { ...input.pullRequest.head, ref: 'automation/template-content-model' },
      },
      files: [
        'packages/create-forge/package.json',
        'packages/create-forge/CHANGELOG.md',
        'templates/default/package.json',
      ],
      versions: { ...input.versions, 'create-forge': { previous: '1.0.3', current: '1.0.4' } },
    }),
  ).toBeUndefined();
});
test('requires a manual baseline for unreleased code or shipped template behavior', () => {
  expect(requiresManualBaseline('content-model', ['packages/content-model/src/model.ts'])).toBe(true);
  expect(
    requiresManualBaseline('content-model', [
      'packages/content-model/src/model.test.ts',
      'packages/content-model/package.json',
    ]),
  ).toBe(false);
  expect(requiresManualBaseline('create-forge', ['templates/default/src/config/site.ts'])).toBe(true);
  expect(
    requiresManualBaseline('create-forge', [
      'templates/default/package.json',
      'templates/default/package-lock.json',
      'packages/create-forge/CHANGELOG.md',
    ]),
  ).toBe(false);
});

test('keeps browser formatter changes out of the automatic peer release path', () => {
  expect(
    selectAutomaticRelease({
      ...input,
      files: ['packages/browser-oxfmt/package.json', 'packages/browser-oxfmt/CHANGELOG.md'],
    }),
  ).toBeUndefined();
});

test('keeps frontmatter releases outside reviewed automatic sources', () => {
  expect(
    selectAutomaticRelease({
      ...input,
      pullRequest: {
        ...input.pullRequest,
        head: { ...input.pullRequest.head, ref: 'automation/markdownlint-frontmatter' },
      },
      files: ['packages/markdownlint-frontmatter/package.json', 'packages/markdownlint-frontmatter/CHANGELOG.md'],
    }),
  ).toBeUndefined();
});

const engine = {
  ...input,
  pullRequest: {
    ...input.pullRequest,
    head: { ...input.pullRequest.head, ref: 'automation/oxfmt-0.83.0', sha: 'c'.repeat(40) },
  },
  files: [
    'package.json',
    'package-lock.json',
    ...[
      'package.json',
      'CHANGELOG.md',
      'native/Cargo.toml',
      'native/Cargo.lock',
      'README.md',
      'src/index.test.ts',
      'src/resolve-options.test.ts',
      'test/packed-browser.ts',
    ].map((file) => 'packages/browser-oxfmt/' + file),
  ],
  versions: { ...input.versions, 'browser-oxfmt': { previous: '0.1.5', current: '0.1.6' } },
  reviewerPermission: () => 'write',
  enginePublishingVerified: true,
  reviews: [
    {
      state: 'APPROVED',
      commit_id: 'c'.repeat(40),
      author_association: 'MEMBER',
      user: { type: 'User', login: 'reviewer' },
    },
  ],
};
test('requires verified publishing and maintainer approval of the exact engine head', () => {
  expect(selectAutomaticRelease(engine)).toBe('browser-oxfmt');
  for (const change of [
    { enginePublishingVerified: false },
    { reviews: [] },
    { reviews: [{ ...engine.reviews[0]!, commit_id: input.sha }] },
    { files: [...engine.files, 'package-other.json'] },
    { sha: 'b'.repeat(40) },
    { appLogin: 'other[bot]' },
  ])
    expect(selectAutomaticRelease({ ...engine, ...change })).toBeUndefined();
  for (const current of ['0.1.7', '0.2.0', '0.1.6-beta.1'])
    expect(
      selectAutomaticRelease({
        ...engine,
        versions: { ...engine.versions, 'browser-oxfmt': { previous: '0.1.5', current } },
      }),
    ).toBeUndefined();
});

test('requires a clean engine baseline and exact regenerated files including locks', () => {
  expect(requiresManualBaseline('browser-oxfmt', ['packages/browser-oxfmt/package.json'])).toBe(true);
  expect(requiresManualBaseline('browser-oxfmt', [])).toBe(false);
  const expected = { tree: 'a'.repeat(40), sourceSha: 'b'.repeat(40), target: '0.83.0' };
  const lock = 'source = "git+https://github.com/oxc-project/oxc.git?tag=oxfmt_v0.83.0#' + expected.sourceSha + '"';
  expect(matchesEngineUpgrade(expected, expected.tree, lock)).toBe(true);
  expect(matchesEngineUpgrade(expected, input.pullRequest.head.ref, lock)).toBe(false);
  expect(matchesEngineUpgrade(expected, expected.tree, lock.replace(expected.sourceSha, input.sha))).toBe(false);
});

test('requires the exact predecessor on npm before automatic publication', () => {
  expect(() => requirePublishedPredecessor('0.1.5', '')).toThrow('published');
  expect(() => requirePublishedPredecessor('0.1.5', '0.1.4')).toThrow('published');
  expect(() => requirePublishedPredecessor('0.1.5', '0.1.5')).not.toThrow();
});
test('accepts a corrected engine proposal after the reviewer approves the new head', () => {
  const approval = engine.reviews[0]!;
  expect(
    selectAutomaticRelease({
      ...engine,
      reviews: [{ ...approval, state: 'CHANGES_REQUESTED', commit_id: input.sha }, approval],
    }),
  ).toBe('browser-oxfmt');
  expect(
    selectAutomaticRelease({ ...engine, reviews: [approval, { ...approval, state: 'CHANGES_REQUESTED' }] }),
  ).toBeUndefined();
});
const markdownlint = {
  ...input,
  pullRequest: {
    ...input.pullRequest,
    head: { ...input.pullRequest.head, ref: 'automation/peer-markdownlint', sha: 'c'.repeat(40) },
  },
  files: input.files.map((file) => file.replace('content-model', 'markdownlint-frontmatter')),
  versions: { ...input.versions, 'markdownlint-frontmatter': { previous: '1.0.0', current: '1.0.1' } },
  trustedMarkdownlint: true,
  reviewerPermission: engine.reviewerPermission,
  reviews: engine.reviews,
  matchesPlan: () => true,
};

test('selects only verified, approved markdownlint patches', () => {
  expect(selectAutomaticRelease(markdownlint)).toBe('markdownlint-frontmatter');
  for (const change of [
    { trustedMarkdownlint: false },
    { reviews: [] },
    { matchesPlan: () => false },
    { files: [...markdownlint.files, 'README.md'] },
    { versions: { ...markdownlint.versions, 'markdownlint-frontmatter': { previous: '1.0.0', current: '1.0.2' } } },
    ...[
      { user: { login: 'other' } },
      { merge_commit_sha: 'b'.repeat(40) },
      { head: input.pullRequest.head },
      { head: { ...markdownlint.pullRequest.head, repo: null } },
    ].map((change) => ({ pullRequest: { ...markdownlint.pullRequest, ...change } })),
  ])
    expect(selectAutomaticRelease({ ...markdownlint, ...change })).toBeUndefined();
});

test('requires a released frontmatter baseline even for earlier manifest changes', () => {
  expect(requiresManualBaseline('markdownlint-frontmatter', ['packages/markdownlint-frontmatter/package.json'])).toBe(
    true,
  );
  expect(requiresManualBaseline('markdownlint-frontmatter', [])).toBe(false);
  expect(selectAutomaticRelease({ ...markdownlint, versions: {} })).toBeUndefined();
});

test('requires repository write access for the approving member on both upgrade paths', () => {
  for (const proposal of [engine, markdownlint]) {
    for (const permission of ['read', 'triage', undefined, 'write', 'maintain', 'admin']) {
      const selected = selectAutomaticRelease({
        ...proposal,
        reviewerPermission: (login: string) => (login === 'reviewer' ? permission : undefined),
      });
      expect(Boolean(selected)).toBe(['write', 'maintain', 'admin'].includes(permission ?? ''));
    }
    expect(selectAutomaticRelease({ ...proposal, files: proposal.files.slice(1) })).toBeUndefined();
  }
});

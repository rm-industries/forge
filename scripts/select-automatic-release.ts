import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { inc, prerelease, valid } from 'semver';

import { prepareOxfmtUpgrade } from './prepare-oxfmt-upgrade.ts';

const commitShaPattern = /^[a-f0-9]{40}$/;
type PullRequest = {
  merged: boolean;
  merge_commit_sha: string;
  user: { login: string };
  base: { ref: string; repo: { full_name: string } };
  head: { sha?: string; ref: string; repo: { full_name: string } | null };
};
type Review = { state: string; commit_id: string; author_association: string; user: { type: string; login: string } };
type ReviewerPermission = (login: string) => string | undefined;
function approved(reviews: Review[], head: string | undefined, permission?: ReviewerPermission) {
  const decisions = new Map<string, Review>();
  for (const review of reviews) {
    if (review.user.type !== 'User' || !['OWNER', 'MEMBER', 'COLLABORATOR'].includes(review.author_association))
      continue;
    if (['CHANGES_REQUESTED', 'APPROVED', 'DISMISSED'].includes(review.state)) decisions.set(review.user.login, review);
  }
  const latest = [...decisions.values()];
  return (
    Boolean(head) &&
    !latest.some((review) => review.state === 'CHANGES_REQUESTED') &&
    latest.some(
      (review) =>
        review.state === 'APPROVED' &&
        review.commit_id === head &&
        ['write', 'maintain', 'admin'].includes(permission?.(review.user.login) ?? ''),
    )
  );
}

export function requirePublishedPredecessor(previousVersion: string, registryVersion: string) {
  if (registryVersion !== previousVersion) throw new Error('The previous package version must already be published.');
}

const releaseSources = {
  'markdownlint-frontmatter': {
    branch: 'automation/peer-markdownlint',
    files: [
      'package.json',
      'package-lock.json',
      'packages/markdownlint-frontmatter/package.json',
      'packages/markdownlint-frontmatter/CHANGELOG.md',
    ],
  },
  'browser-oxfmt': {
    branch: 'automation/oxfmt-',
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
  },
  'content-model': {
    branch: 'automation/peer-',
    files: [
      'package.json',
      'package-lock.json',
      'packages/content-model/package.json',
      'packages/content-model/CHANGELOG.md',
    ],
  },
} as const;

export function selectAutomaticRelease({
  pullRequest,
  repository,
  appLogin,
  sha,
  files,
  versions,
  trustedMarkdownlint,
  matchesPlan,
  reviews = [],
  reviewerPermission,
  enginePublishingVerified = false,
}: {
  pullRequest: PullRequest;
  repository: string;
  appLogin: string;
  sha: string;
  files: string[];
  versions: Partial<Record<keyof typeof releaseSources | 'create-forge', { previous: string; current: string }>>;
  trustedMarkdownlint?: boolean;
  matchesPlan?: () => boolean;
  reviews?: Review[];
  reviewerPermission?: ReviewerPermission;
  enginePublishingVerified?: boolean;
}) {
  if (!commitShaPattern.test(sha)) throw new Error('Release commit must be a full SHA.');
  if (
    !appLogin ||
    !pullRequest.merged ||
    pullRequest.merge_commit_sha !== sha ||
    pullRequest.user.login !== appLogin ||
    pullRequest.base.ref !== 'main' ||
    pullRequest.base.repo.full_name !== repository ||
    pullRequest.head.repo?.full_name !== repository
  )
    return undefined;
  for (const [slug, source] of Object.entries(releaseSources)) {
    const packageSlug = slug as keyof typeof releaseSources;
    if (
      !pullRequest.head.ref.startsWith(source.branch) ||
      !files.length ||
      files.some((file) => !(source.files as readonly string[]).includes(file))
    )
      continue;
    if (
      !files.includes(`packages/${packageSlug}/package.json`) ||
      !files.includes(`packages/${packageSlug}/CHANGELOG.md`)
    )
      continue;
    if (
      packageSlug !== 'content-model' &&
      (!source.files.every((file) => files.includes(file)) ||
        !approved(reviews, pullRequest.head.sha, reviewerPermission))
    )
      continue;
    if (packageSlug === 'browser-oxfmt') {
      const target = pullRequest.head.ref.slice(source.branch.length);
      if (!enginePublishingVerified || valid(target) !== target || prerelease(target)) continue;
    }
    const version = versions[packageSlug];
    if (!version) continue;
    const { previous, current } = version;
    if (
      !valid(previous) ||
      !valid(current) ||
      prerelease(previous) ||
      prerelease(current) ||
      inc(previous, 'patch') !== current
    )
      return undefined;
    if (
      packageSlug === 'markdownlint-frontmatter' &&
      (pullRequest.head.ref !== source.branch || !trustedMarkdownlint || !matchesPlan?.())
    )
      return undefined;
    return packageSlug;
  }
  return undefined;
}

export function requiresManualBaseline(slug: keyof typeof releaseSources | 'create-forge', files: string[]) {
  if (slug === 'browser-oxfmt') return files.some(Boolean);
  const packageRoot = `packages/${slug}/`;
  if (slug === 'markdownlint-frontmatter') return files.some((file) => file.startsWith(packageRoot));
  const metadataFiles = ['package.json', 'CHANGELOG.md', 'README.md', 'vitest.config.ts'];
  return files.some((file) => {
    if (file.startsWith(packageRoot))
      return !metadataFiles.includes(file.slice(packageRoot.length)) && !file.endsWith('.test.ts');
    return (
      slug === 'create-forge' &&
      file.startsWith('templates/default/') &&
      !['templates/default/package.json', 'templates/default/package-lock.json'].includes(file)
    );
  });
}

function matchesMarkdownlintPlan() {
  const cwd = mkdtempSync(resolve(tmpdir(), 'forge-peer-'));
  try {
    const archive = execFileSync(
      'git',
      [
        'archive',
        'HEAD^',
        'package.json',
        'package-lock.json',
        'packages/*/package.json',
        'packages/markdownlint-frontmatter/CHANGELOG.md',
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    execFileSync('tar', ['-x'], { cwd, input: archive });
    const target = JSON.parse(readFileSync('package.json', 'utf8')).devDependencies.markdownlint;
    const plan = JSON.parse(
      execFileSync(
        process.execPath,
        [resolve('scripts/prepare-peer-upgrade.ts'), 'markdownlint', '--version', target, '--write'],
        { cwd, encoding: 'utf8' },
      ),
    );
    if (!plan.changed) return false;
    execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts'], { cwd });
    const lock = JSON.parse(readFileSync(resolve(cwd, 'package-lock.json'), 'utf8'));
    return (
      lock.packages['node_modules/markdownlint'].version === target &&
      releaseSources['markdownlint-frontmatter'].files.every((file) =>
        readFileSync(file).equals(readFileSync(resolve(cwd, file))),
      )
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
export function matchesEngineUpgrade(
  expected: { tree: string; target: string; sourceSha: string },
  tree: string,
  lock: string,
) {
  const sources = lock
    .split('\n')
    .filter((line) => line.startsWith('source = "git+https://github.com/oxc-project/oxc.git?'));
  return (
    tree === expected.tree &&
    sources.length > 0 &&
    sources.every(
      (line) =>
        line ===
        `source = "git+https://github.com/oxc-project/oxc.git?tag=oxfmt_v${expected.target}#${expected.sourceSha}"`,
    )
  );
}

// Reproduce the proposal from the first parent, including both dependency resolvers.
// A separate index lets Git compare every tracked byte and file mode with the merge.
async function verifyEngineUpgrade(target: string) {
  const cwd = mkdtempSync(resolve(tmpdir(), 'forge-oxfmt-'));
  try {
    const git = (...args: string[]) =>
      execFileSync('git', ['--work-tree', cwd, ...args], {
        encoding: 'utf8',
        env: { ...process.env, GIT_INDEX_FILE: resolve(cwd, '.index') },
      }).trim();
    git('read-tree', 'HEAD^');
    git('checkout-index', '--all');
    const plan = await prepareOxfmtUpgrade(cwd, target);
    if (!plan.changed || !plan.sourceSha) return false;
    const run = (command: string, ...args: string[]) =>
      execFileSync(command, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
    run('npm', 'install', '--package-lock-only', '--ignore-scripts');
    run('cargo', 'metadata', '--format-version', '1', '--manifest-path', 'packages/browser-oxfmt/native/Cargo.toml');
    run(resolve('node_modules/.bin/oxfmt'), '--write', 'package.json', 'package-lock.json', 'packages/browser-oxfmt');
    git('add', '-u');
    return matchesEngineUpgrade(
      { tree: git('write-tree'), target, sourceSha: plan.sourceSha },
      git('rev-parse', 'HEAD^{tree}'),
      readFileSync('packages/browser-oxfmt/native/Cargo.lock', 'utf8'),
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

async function run() {
  const repository = process.env.GITHUB_REPOSITORY;
  const sha = process.env.GITHUB_SHA;
  const appSlug = process.env.APP_SLUG;
  if (!repository || !sha || !appSlug || !commitShaPattern.test(sha))
    throw new Error('Repository, SHA and configured App identity are required.');
  const api = (path: string) =>
    JSON.parse(execFileSync('gh', ['api', `repos/${repository}/${path}`], { encoding: 'utf8' }));
  const associations = api(`commits/${sha}/pulls`) as { number: number; user: { login: string } }[];
  const candidates = associations.filter((pr) => pr.user.login === `${appSlug}[bot]`);
  if (candidates.length !== 1) {
    console.log('eligible=false');
    return;
  }
  const pullRequest = api(`pulls/${candidates[0]!.number}`) as PullRequest;
  const files = execFileSync('git', ['diff', '--name-only', 'HEAD^', 'HEAD'], { encoding: 'utf8' }).trim().split('\n');
  const versions = Object.fromEntries(
    Object.keys(releaseSources).map((slug) => {
      const path = `packages/${slug}/package.json`;
      const previous = JSON.parse(execFileSync('git', ['show', `HEAD^:${path}`], { encoding: 'utf8' }))
        .version as string;
      const current = JSON.parse(readFileSync(path, 'utf8')).version as string;
      return [slug, { previous, current }];
    }),
  ) as Parameters<typeof selectAutomaticRelease>[0]['versions'];
  const trustedMarkdownlint = process.env.MARKDOWNLINT_TRUSTED_PUBLISHING_VERIFIED === 'true';
  const enginePublishingVerified = process.env.BROWSER_OXFMT_AUTO_VERIFIED === 'true';
  const reviews =
    (trustedMarkdownlint && pullRequest.head.ref === releaseSources['markdownlint-frontmatter'].branch) ||
    (enginePublishingVerified && pullRequest.head.ref.startsWith(releaseSources['browser-oxfmt'].branch))
      ? (
          JSON.parse(
            execFileSync(
              'gh',
              [
                'api',
                '--paginate',
                '--slurp',
                `repos/${repository}/pulls/${candidates[0]!.number}/reviews?per_page=100`,
              ],
              { encoding: 'utf8' },
            ),
          ) as Review[][]
        ).flat()
      : [];
  const selected = selectAutomaticRelease({
    trustedMarkdownlint,
    matchesPlan: matchesMarkdownlintPlan,
    pullRequest,
    repository,
    appLogin: `${appSlug}[bot]`,
    sha,
    files,
    versions,
    enginePublishingVerified,
    reviews,
    reviewerPermission: (login) =>
      api(`collaborators/${encodeURIComponent(login)}/permission`).permission as string | undefined,
  });
  if (selected) {
    const previousVersion = versions[selected]!.previous;
    const tag = `${selected}-v${previousVersion}`;
    let releasedSha: string;
    try {
      releasedSha = api(`commits/${tag}`).sha as string;
    } catch (error) {
      if (!(error instanceof Error) || !String((error as Error & { stderr?: string }).stderr).includes('HTTP 404'))
        throw error;
      console.error(`::notice title=Manual baseline required::Publish ${tag} before enabling another automatic patch.`);
      console.log('eligible=false');
      return;
    }
    if (!commitShaPattern.test(releasedSha)) throw new Error('Published tag must resolve to a full commit SHA.');
    execFileSync('git', ['fetch', '--no-tags', '--depth=1', 'origin', releasedSha], {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    const changes = execFileSync(
      'git',
      [
        'diff',
        '--name-only',
        releasedSha,
        selected === 'content-model' ? 'HEAD' : 'HEAD^',
        '--',
        `packages/${selected}`,
      ],
      {
        encoding: 'utf8',
      },
    )
      .trim()
      .split('\n');
    if (requiresManualBaseline(selected, changes)) {
      console.error(
        '::notice title=Manual baseline required::Unreleased implementation or template changes require a separate reviewed release.',
      );
      console.log('eligible=false');
      return;
    }
    if (
      selected === 'browser-oxfmt' &&
      !(await verifyEngineUpgrade(pullRequest.head.ref.slice(releaseSources['browser-oxfmt'].branch.length)))
    ) {
      console.error('::notice::Engine upgrade differs from the regenerated proposal. Use a reviewed tag release.');
      console.log('eligible=false');
      return;
    }
    const registryVersion = execFileSync('npm', ['view', `@rm-industries/${selected}@${previousVersion}`, 'version'], {
      encoding: 'utf8',
    }).trim();
    requirePublishedPredecessor(previousVersion, registryVersion);
  }
  console.log(`eligible=${Boolean(selected)}`);
  if (selected) console.log(`package=${selected}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();

// Regression check for generated starters: standalone browser commands build the latest source
// before checking it, a failed build stops them, and prebuilt commands leave the artifact alone.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

import { lighthouseChromeEnv } from '../../../scripts/test-template.ts';

const packageDirectory = resolve(import.meta.dirname, '..');
const root = resolve(packageDirectory, '../..');
const fixture = mkdtempSync(join(tmpdir(), 'forge-build-freshness-'));

const homepage = 'src/pages/index.astro';
const freshnessSpec = `import { expect, test } from '@playwright/test';

test('serves the expected homepage build', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(process.env.FORGE_FRESHNESS_MARKER ?? '', { exact: true })).toBeVisible();
});
`;

const npm = (cwd: string, ...args: string[]) =>
  execFileSync('npm', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const runSiteScript = (site: string, script: string, marker: string, args: string[] = []) => {
  const result = spawnSync('npm', ['run', script, ...(args.length > 0 ? ['--', ...args] : [])], {
    cwd: site,
    encoding: 'utf8',
    env: { ...process.env, FORGE_FRESHNESS_MARKER: marker, LHCI_COLLECT__NUMBER_OF_RUNS: '1' },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};
const runFreshnessSpec = (site: string, script: string, marker: string) =>
  runSiteScript(site, script, marker, ['--project=chromium', 'tests/build-freshness.spec.ts']);
const expectPass = (result: { status: number | null; output: string }, label: string) =>
  assert.equal(result.status, 0, `${label} failed:\n${result.output}`);

const showOnHomepage = (site: string, marker: string) => {
  const path = join(site, homepage);
  const source = readFileSync(path, 'utf8').replace(/ <span data-freshness>[^<]*<\/span>/u, '');
  const updated = source.replace('</h1>', ` <span data-freshness>${marker}</span></h1>`);
  assert.notEqual(updated, source, `${homepage} has no heading to edit.`);
  writeFileSync(path, updated);
};
const builtHomepage = (site: string) => readFileSync(join(site, 'dist/index.html'), 'utf8');
const hashArtifact = (site: string) => {
  const hash = createHash('sha256');
  const dist = join(site, 'dist');
  const entries = readdirSync(dist, { recursive: true, withFileTypes: true })
    .map((entry) => ({ entry, path: relative(dist, join(entry.parentPath, entry.name)) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  for (const { entry, path } of entries) {
    hash.update(path);
    // The directory entry's own type, so no separate stat can race the read.
    if (entry.isFile()) hash.update(readFileSync(join(dist, path)));
  }
  return hash.digest('hex');
};
const auditedUrls = (site: string) =>
  readdirSync(join(site, '.lighthouseci'))
    .filter((name) => name.startsWith('lhr-') && name.endsWith('.json'))
    .map(
      (name) =>
        (JSON.parse(readFileSync(join(site, '.lighthouseci', name), 'utf8')) as { requestedUrl: string }).requestedUrl,
    );

const assertBuildFreshness = (site: string, starter: string) => {
  rmSync(join(site, 'dist'), { recursive: true, force: true });
  rmSync(join(site, '.astro'), { recursive: true, force: true });
  writeFileSync(join(site, 'tests/build-freshness.spec.ts'), freshnessSpec);

  // A clean checkout, then a second edit, must both reach the browser without a manual build.
  for (const marker of [`${starter} first edit`, `${starter} second edit`]) {
    showOnHomepage(site, marker);
    expectPass(runFreshnessSpec(site, 'test:e2e', marker), `${starter} test:e2e after "${marker}"`);
  }
  const audited = `${starter} audited edit`;
  showOnHomepage(site, audited);
  rmSync(join(site, '.lighthouseci'), { recursive: true, force: true });
  expectPass(runSiteScript(site, 'lighthouse:ci', audited), `${starter} lighthouse:ci`);
  assert.ok(builtHomepage(site).includes(audited), `${starter} Lighthouse audited a build without the latest edit.`);
  const auditedPaths = new Set(auditedUrls(site).map((url) => new URL(url).pathname));
  // The minimal starter has no listing/detail pair, so Lighthouse samples only its homepage.
  if (starter === 'minimal')
    assert.deepEqual([...auditedPaths], ['/'], `${starter} Lighthouse sampled more than the homepage.`);
  else assert.ok(auditedPaths.size > 0, `${starter} Lighthouse wrote no reports.`);

  // A broken build must fail before the stale (but otherwise passing) artifact is served or audited.
  const broken = join(site, 'src/pages/broken-build.astro');
  writeFileSync(broken, "---\nthrow new Error('Intentional build failure');\n---\n");
  try {
    const browser = runFreshnessSpec(site, 'test:e2e', audited);
    assert.notEqual(browser.status, 0, `${starter} test:e2e passed despite a failed build.`);
    assert.doesNotMatch(browser.output, /Running \d+ test/u, `${starter} test:e2e ran after a failed build.`);
    rmSync(join(site, '.lighthouseci'), { recursive: true, force: true });
    const audit = runSiteScript(site, 'lighthouse:ci', audited);
    assert.notEqual(audit.status, 0, `${starter} lighthouse:ci passed despite a failed build.`);
    assert.ok(!existsSync(join(site, '.lighthouseci')), `${starter} Lighthouse ran after a failed build.`);
  } finally {
    rmSync(broken);
  }

  // Prebuilt commands check the existing artifact even when the source has moved on.
  const built = `${starter} prebuilt artifact`;
  showOnHomepage(site, built);
  npm(site, 'run', 'build');
  const artifact = hashArtifact(site);
  showOnHomepage(site, `${starter} edit after the build`);
  expectPass(runFreshnessSpec(site, 'test:e2e:prebuilt', built), `${starter} test:e2e:prebuilt`);
  expectPass(runSiteScript(site, 'lighthouse:ci:prebuilt', built), `${starter} lighthouse:ci:prebuilt`);
  assert.equal(hashArtifact(site), artifact, `${starter} prebuilt checks changed the artifact.`);
  console.log(
    `${starter}: standalone checks rebuilt each edit, stopped on a failed build and kept the prebuilt artifact.`,
  );
};

const packGenerator = () => {
  const workspace = '@rm-industries/create-forge';
  npm(root, 'run', 'build', '--workspace', workspace);
  const [result] = JSON.parse(
    npm(root, 'pack', '--ignore-scripts', '--json', '--workspace', workspace, '--pack-destination', fixture),
  ) as { filename: string }[];
  assert(result);
  return join(fixture, result.filename);
};

try {
  const cli = process.env.FORGE_CLI_TARBALL ? resolve(process.env.FORGE_CLI_TARBALL) : packGenerator();
  npm(fixture, 'install', '--ignore-scripts', '--no-audit', '--no-fund', cli);
  for (const starter of ['default', 'minimal']) {
    const site = join(fixture, `${starter}-site`);
    execFileSync(join(fixture, 'node_modules/.bin/create-forge'), [site, '--starter', starter, '--yes', '--no-git'], {
      cwd: fixture,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    if (starter === 'default') {
      npm(
        site,
        'exec',
        '--',
        'playwright',
        'install',
        ...(process.env.GITHUB_ACTIONS ? ['--with-deps'] : []),
        'chromium',
      );
    }
    Object.assign(process.env, lighthouseChromeEnv(site));
    assertBuildFreshness(site, starter);
  }
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

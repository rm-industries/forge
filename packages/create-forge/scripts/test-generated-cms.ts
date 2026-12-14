import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const packageDirectory = resolve(import.meta.dirname, '..');
const root = resolve(packageDirectory, '../..');
const fixture = mkdtempSync(join(tmpdir(), 'forge-generated-cms-'));
const model = '@rm-industries/content-model';
const markdownlintRule = '@rm-industries/markdownlint-frontmatter@0.1.0';

const command = (cwd: string, executable: string, args: string[]) =>
  execFileSync(executable, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const npm = (cwd: string, ...args: string[]) => command(cwd, 'npm', args);

const pack = (workspace: string) => {
  npm(root, 'run', 'build', '--workspace', workspace);
  const [result] = JSON.parse(
    npm(root, 'pack', '--ignore-scripts', '--json', '--workspace', workspace, '--pack-destination', fixture),
  ) as { filename: string; version: string; integrity: string }[];
  assert(result);
  return { ...result, path: join(fixture, result.filename) };
};

try {
  const cli = process.env.FORGE_CLI_TARBALL
    ? resolve(process.env.FORGE_CLI_TARBALL)
    : pack('@rm-industries/create-forge').path;
  const site = join(fixture, 'site');
  npm(fixture, 'install', '--ignore-scripts', '--no-audit', '--no-fund', cli);
  command(fixture, join(fixture, 'node_modules/.bin/create-forge'), [site, '--yes', '--no-install', '--no-git']);
  // Rehearse a coordinated upgrade from a known compatible pair in a generated project.
  npm(site, 'install', '--save-exact', 'oxfmt@0.74.0', '@rm-industries/browser-oxfmt@0.1.2');
  npm(site, 'install', '--save-exact', 'oxfmt@0.82.0', '@rm-industries/browser-oxfmt@0.1.5');
  npm(site, 'install', '--save-dev', '--save-exact', markdownlintRule);
  const { version } = JSON.parse(readFileSync(join(root, 'packages/content-model/package.json'), 'utf8'));
  const registry = process.argv.includes('--registry');
  const release = registry
    ? { version, integrity: npm(site, 'view', `${model}@${version}`, 'dist.integrity').trim() }
    : pack(model);
  if ('path' in release) npm(site, 'install', '--save-exact', release.path);
  npm(site, 'ci');
  const lock = JSON.parse(readFileSync(join(site, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages['node_modules/oxfmt'].version, '0.82.0');
  assert.equal(lock.packages['node_modules/@rm-industries/browser-oxfmt'].version, '0.1.5');
  const installed = lock.packages[`node_modules/${model}`];
  assert.equal(installed.version, release.version);
  assert.equal(installed.integrity, release.integrity);
  console.log(`Testing ${model}@${installed.version} (${installed.integrity})`);

  cpSync(join(packageDirectory, 'fixtures/cms-singletons'), site, { recursive: true });
  rmSync(join(site, '.markdownlint-cli2.jsonc'));
  renameSync(join(site, '.markdownlint.json'), join(site, '.markdownlint-rules.json'));
  renameSync(join(site, 'markdownlint-cli2.mjs'), join(site, '.markdownlint-cli2.mjs'));
  const registryPath = join(site, 'src/config/content-models/registry.ts');
  const registrySource = readFileSync(registryPath, 'utf8');
  assert(registrySource.includes('defineModels([articleContentModel, publisherContentModel])'));
  writeFileSync(
    registryPath,
    registrySource.replace(
      'export const contentModels = defineModels([articleContentModel, publisherContentModel])',
      "import { pagesModel } from './pages.ts';\n\nexport const contentModels = defineModels([articleContentModel, publisherContentModel, pagesModel])",
    ),
  );
  npm(site, 'run', 'build');
  npm(site, 'exec', '--', 'playwright', 'install', ...(process.env.GITHUB_ACTIONS ? ['--with-deps'] : []), 'chromium');
  const listener = createServer();
  await new Promise<void>((ready) => listener.listen(0, '127.0.0.1', ready));
  const address = listener.address();
  assert(address && typeof address !== 'string');
  await new Promise<void>((ready) => listener.close(() => ready()));
  execFileSync('npm', ['run', 'test:e2e', '--', '--project=chromium', 'cms-singletons.spec.ts'], {
    cwd: site,
    env: { ...process.env, PLAYWRIGHT_PORT: String(address.port) },
    stdio: 'inherit',
  });
  const contentPaths = ['src/content/business.md', 'src/content/contact.md', 'src/content/articles/cms-article.md'];
  npm(site, 'exec', '--', 'markdownlint-cli2', ...contentPaths);
  for (const path of contentPaths.slice(0, 2)) {
    const filename = join(site, path);
    const original = readFileSync(filename, 'utf8');
    const reversed = original.replace(/^(---\n)([^\n]+\n)([^\n]+\n)/u, '$1$3$2');
    assert.notEqual(reversed, original);
    writeFileSync(filename, reversed);
    npm(site, 'exec', '--', 'markdownlint-cli2', '--fix', path);
    assert.equal(readFileSync(filename, 'utf8'), original);
  }
  npm(site, 'run', 'build');
  assert.match(readFileSync(join(site, 'dist/cms-business/index.html'), 'utf8'), /<p>Saved business summary<\/p>/u);
  assert.match(readFileSync(join(site, 'dist/cms-business/index.html'), 'utf8'), /<p>Saved opening hours<\/p>/u);
  console.log('Markdown saves match CLI formatting and lint order. Astro rebuilt with the saved Markdown and JSON.');
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

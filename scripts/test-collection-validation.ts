import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { captureNpm, prepareTemplate } from './test-template.ts';

// Builds the default starter with the collection validation example from the content guides,
// then breaks its content one way at a time. Outcomes are checked by exit code, rendered
// output and the entry or file names this fixture controls, never by Astro's log wording.
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = join(repositoryRoot, 'fixtures/collection-validation');
const services = 'src/data/services.json';
const announcements = 'src/content/announcements';

const runNpmOrThrow = async (site: string, args: string[]) => {
  const { code, output } = await captureNpm(site, args);
  if (code !== 0) throw new Error(`npm ${args.join(' ')} failed with exit code ${code}:\n${output}`);
};

// A clean build per scenario: Astro keeps loaded entries in a cache, and a file loader whose
// source disappeared would otherwise keep serving the previous build's entries.
const build = async (site: string) => {
  for (const path of ['dist', '.astro', 'node_modules/.astro'])
    await rm(join(site, path), { recursive: true, force: true });
  return captureNpm(site, ['run', 'build']);
};

const page = (site: string) => readFile(join(site, 'dist/services/index.html'), 'utf8');
const headings = (html: string) => [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/gu)].map(([, text]) => text?.trim());

const expectRendered = async (site: string, label: string, announcement: string) => {
  const { code, output } = await build(site);
  if (code !== 0) throw new Error(`${label}: the build failed with exit code ${code}:\n${output}`);
  const html = await page(site);
  const rendered = headings(html);
  const expected = ['Discovery workshop', 'Content audit', 'Launch support'];
  if (JSON.stringify(rendered.slice(0, 3)) !== JSON.stringify(expected)) {
    throw new Error(`${label}: services rendered as ${rendered.join(', ')}, expected ${expected.join(', ')}.`);
  }
  if (!html.includes(announcement)) throw new Error(`${label}: the page does not show "${announcement}".`);
  console.log(`${label}: built and rendered the services in order.`);
};

const expectRejected = async (site: string, label: string, diagnostics: readonly string[]) => {
  const { code, output } = await build(site);
  if (code === 0) throw new Error(`${label}: the build unexpectedly passed:\n${output}`);
  const missing = diagnostics.filter((text) => !output.includes(text));
  if (missing.length > 0) {
    throw new Error(`${label}: the build failed without naming ${missing.join(', ')}:\n${output}`);
  }
  const named = diagnostics.length > 0 ? ` and named ${diagnostics.join(', ')}` : '';
  console.log(`${label}: the build exited with code ${code}${named}.`);
};

// Changes the services source for one check, then restores the valid file.
const replacingServices = async (site: string, change: (path: string) => Promise<void>, check: () => Promise<void>) => {
  const path = join(site, services);
  const original = await readFile(path, 'utf8');
  try {
    await change(path);
    await check();
  } finally {
    await writeFile(path, original);
  }
};

const withServices = (site: string, source: string, check: () => Promise<void>) =>
  replacingServices(site, (path) => writeFile(path, source), check);

const withoutServices = (site: string, check: () => Promise<void>) =>
  replacingServices(site, (path) => rm(path), check);

const readValidServiceEntries = async (site: string) =>
  JSON.parse(await readFile(join(site, services), 'utf8')) as Array<{ id: string; order: number }>;

const testCollectionValidation = async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-collections-'));
  const site = join(root, 'site');
  try {
    await prepareTemplate(site);
    await cp(fixture, site, { recursive: true, filter: (source) => !source.endsWith('README.md') });
    await runNpmOrThrow(site, ['install']);
    await runNpmOrThrow(site, ['run', 'typecheck']);
    await runNpmOrThrow(site, ['run', 'test:coverage']);

    await expectRendered(site, 'Valid content', 'Launch week');
    const entries = await readValidServiceEntries(site);

    await withServices(site, '[{ "id": "discovery-workshop", "title": ', () =>
      expectRejected(site, 'Malformed JSON', [services]),
    );
    await withServices(
      site,
      JSON.stringify(entries.map((entry) => (entry.id === 'content-audit' ? { ...entry, order: 'second' } : entry))),
      () => expectRejected(site, 'Invalid entry', ['content-audit', 'order']),
    );
    await withServices(
      site,
      JSON.stringify(entries.map((entry) => (entry.id === 'launch-support' ? { ...entry, order: 2 } : entry))),
      () => expectRejected(site, 'Duplicate order', ['services', 'content-audit', 'launch-support', 'order 2']),
    );
    await withoutServices(site, () => expectRejected(site, 'Missing required file', ['services', 'no entries']));
    await withServices(site, '[]', () => expectRejected(site, 'Empty required file', ['services', 'no entries']));
    // Astro's file loader throws on null itself; assert only the failed build, not its wording.
    await withServices(site, 'null', () => expectRejected(site, 'Null required file', []));

    await rm(join(site, announcements), { recursive: true });
    await mkdir(join(site, announcements));
    await expectRendered(site, 'Empty optional collection', 'No announcements yet');
    console.log('Verified fail-fast collection validation in production builds.');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await testCollectionValidation();
}

import { execFileSync, spawn } from 'node:child_process';
import { access, copyFile, cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertStarterIsolation } from './verify-template.ts';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixtureRoot = join(repositoryRoot, 'packages/create-forge/fixtures');
const excluded = new Set([
  'node_modules',
  'package-lock.json',
  'dist',
  '.astro',
  'coverage',
  '.lighthouseci',
  'playwright-report',
  'test-results',
]);

export const prepareTemplate = async (destination: string) => {
  // Fail rather than mix a stale build into the canonical source.
  try {
    await access(destination);
    throw new Error(`Template destination already exists: ${destination}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await cp(join(repositoryRoot, 'templates/default'), destination, {
    recursive: true,
    filter: (source) => !excluded.has(basename(source)),
  });
  await assertStarterIsolation(destination);
  for (const path of await readdir(join(fixtureRoot, 'starter-unit'), { recursive: true })) {
    if (path.endsWith('.test.ts')) await copyFile(join(fixtureRoot, 'starter-unit', path), join(destination, path));
  }
  for (const name of await readdir(join(fixtureRoot, 'starter-tests'))) {
    await copyFile(join(fixtureRoot, 'starter-tests', name), join(destination, 'tests', `starter-${name}`));
  }
};

const run = async (directory: string, args: string[]) =>
  new Promise<void>((resolvePromise, reject) => {
    const child = spawn('npm', args, { cwd: directory, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolvePromise() : reject(new Error(`npm ${args.join(' ')} failed: ${code}`)),
    );
  });

const testCustomization = async () => {
  const siteName = 'Ace Home Exterior Maintenance';
  const root = await mkdtemp(join(tmpdir(), 'forge-customization-'));
  const defaultDirectory = join(root, 'starter');
  try {
    await prepareTemplate(defaultDirectory);
    // Starter identity assertions belong to the canonical fixture, not edited content.
    for (const path of await readdir(join(fixtureRoot, 'starter-unit'), { recursive: true })) {
      if (path.endsWith('.test.ts')) await rm(join(defaultDirectory, path));
    }
    for (const name of await readdir(join(fixtureRoot, 'starter-tests'))) {
      await rm(join(defaultDirectory, 'tests', `starter-${name}`));
    }
    const customize = async (directory: string): Promise<void> => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) await customize(path);
        else if (!entry.name.endsWith('.test.ts') && /\.(?:ts|astro|md|css)$/u.test(entry.name)) {
          const original = await readFile(path, 'utf8');
          const updated = original
            .replaceAll('/about/', '/studio/')
            .replaceAll('designing-a-calm-starting-point', 'our-first-story')
            .replaceAll('Designing a calm starting point', 'Our first story')
            .replaceAll('A useful foundation, not a finished identity.', 'Meet our studio')
            .replace("darkTheme: FlavorName = 'mocha'", "darkTheme: FlavorName = 'macchiato'");
          if (updated !== original) await writeFile(path, updated);
        }
      }
    };
    await customize(join(defaultDirectory, 'src'));
    const siteConfigPath = join(defaultDirectory, 'src/config/site.ts');
    const siteConfig = await readFile(siteConfigPath, 'utf8');
    const customizedSiteConfig = siteConfig.replace("name: 'Forge',", `name: '${siteName}',`);
    if (customizedSiteConfig === siteConfig) throw new Error('Could not set the long site name for the overflow test.');
    await writeFile(siteConfigPath, customizedSiteConfig);
    await rename(join(defaultDirectory, 'src/pages/about.astro'), join(defaultDirectory, 'src/pages/studio.astro'));
    await rename(
      join(defaultDirectory, 'src/content/articles/designing-a-calm-starting-point.md'),
      join(defaultDirectory, 'src/content/articles/our-first-story.md'),
    );
    await run(defaultDirectory, ['install']);
    for (const command of ['test', 'build', 'validate:build']) await run(defaultDirectory, ['run', command]);
    await run(defaultDirectory, ['exec', '--', 'playwright', 'install', '--with-deps', 'chromium']);
    await run(defaultDirectory, ['run', 'test:e2e:prebuilt', '--', '--project=chromium', '--workers=2']);
    await access(join(defaultDirectory, 'dist/studio/index.html'));
    const article = await readFile(join(defaultDirectory, 'dist/articles/our-first-story/index.html'), 'utf8');
    if (!article.includes('Our first story')) throw new Error('Customized article was not built.');
    try {
      await access(join(defaultDirectory, 'dist/about/index.html'));
      throw new Error('Customized route retained the starter output.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    console.log('Verified customized template unit, build and Chromium commands.');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

// Prebuilt commands keep each marked dist/ intact.
// Parallel worktrees: two distinguishable builds (one mounted below a base path) on
// separate PLAYWRIGHT_PORT values, next to unrelated servers that must stay untouched.
const previewProbe = `import { writeFileSync } from 'node:fs';

import { test } from '@playwright/test';

import { resolvePreviewPath } from './support/site';

test('records the preview it visits', async ({ page }) => {
  await page.goto(resolvePreviewPath('/'));
  const identity = await (await page.request.get(resolvePreviewPath('/preview-identity.txt'))).text();
  writeFileSync('preview-probe.json', JSON.stringify({ url: page.url(), identity }));
  if (process.env.PREVIEW_PROBE_FAIL) throw new Error('Requested preview probe failure.');
});
`;
const chromiumE2e = ['run', 'test:e2e:prebuilt', '--', '--project=chromium'];
const lighthouseCi = ['run', 'lighthouse:ci:prebuilt'];

// Lighthouse reuses the site's Playwright Chromium, so runners without a system Chrome work too.
export const lighthouseChromePath = (site: string) =>
  process.env.CHROME_PATH ??
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import { chromium } from '@playwright/test'; process.stdout.write(chromium.executablePath());",
    ],
    { cwd: site, encoding: 'utf8' },
  );

// Playwright's Chromium can't create its sandbox on Ubuntu runners (unprivileged user namespaces are restricted),
// so Lighthouse launches it with the same flags as the GitLab Lighthouse jobs.
const lighthouseChromeFlags = '--no-sandbox --disable-dev-shm-usage --disable-gpu';
export const lighthouseChromeEnv = (site: string) => ({
  CHROME_PATH: lighthouseChromePath(site),
  LHCI_COLLECT__SETTINGS__CHROME_FLAGS: process.env.LHCI_COLLECT__SETTINGS__CHROME_FLAGS ?? lighthouseChromeFlags,
});

const listen = async (server: Server, port = 0, host = '127.0.0.1') => {
  await new Promise<void>((ready, reject) => {
    server.once('error', reject);
    server.listen(port, host, ready);
  });
  return (server.address() as AddressInfo).port;
};
const closeServer = (server: Server) => new Promise<void>((done) => server.close(() => done()));
const freePort = async () => {
  const probe = createServer();
  const port = await listen(probe);
  await closeServer(probe);
  return port;
};
const assertPortReleased = async (port: number) => {
  const server = createServer();
  try {
    await listen(server, port);
  } catch (cause) {
    throw new Error(`Preview port ${port} was not released.`, { cause });
  }
  await closeServer(server);
};
const supportsIpv6Loopback = async () => {
  const probe = createServer();
  try {
    await listen(probe, 0, '::1');
  } catch {
    return false;
  }
  await closeServer(probe);
  return true;
};

/** Runs npm in a directory and resolves with its exit code and combined output, whatever the outcome. */
export const captureNpm = (directory: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  new Promise<{ code: number | null; output: string }>((resolvePromise, reject) => {
    const child = spawn('npm', args, { cwd: directory, env: { ...process.env, ...env } });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('exit', (code) => resolvePromise({ code, output }));
  });
const expectNpmSuccess = async (directory: string, args: string[], env: NodeJS.ProcessEnv) => {
  const { code, output } = await captureNpm(directory, args, env);
  if (code !== 0) throw new Error(`npm ${args.join(' ')} failed in ${directory}: ${code}\n${output}`);
};
const expectNpmFailure = async (directory: string, args: string[], env: NodeJS.ProcessEnv, message: string) => {
  const { code, output } = await captureNpm(directory, args, env);
  if (code === 0) throw new Error(`npm ${args.join(' ')} unexpectedly passed in ${directory}.`);
  if (!output.includes(message)) throw new Error(`npm ${args.join(' ')} did not report "${message}":\n${output}`);
};

type PreviewSite = {
  name: string;
  directory: string;
  base: string;
  port: number;
  env: { PUBLIC_SITE_URL: string; PLAYWRIGHT_PORT: string };
};

const preparePreviewSites = async (root: string) => {
  const site = async (name: string, siteUrl: string): Promise<PreviewSite> => {
    const port = await freePort();
    return {
      name,
      directory: join(root, name),
      base: new URL(siteUrl).pathname,
      port,
      env: { PUBLIC_SITE_URL: siteUrl, PLAYWRIGHT_PORT: String(port) },
    };
  };
  const sites = [await site('root', 'https://root.example/'), await site('mounted', 'https://mounted.example/docs/')];
  const [first, second] = sites as [PreviewSite, PreviewSite];
  await prepareTemplate(first.directory);
  await writeFile(join(first.directory, 'tests/preview-probe.spec.ts'), previewProbe);
  await run(first.directory, ['install']);
  await run(first.directory, ['exec', '--', 'playwright', 'install', '--with-deps', 'chromium']);
  const lighthouseEnv = { LHCI_COLLECT__NUMBER_OF_RUNS: '1', ...lighthouseChromeEnv(first.directory) };
  await cp(first.directory, second.directory, { recursive: true, verbatimSymlinks: true });
  for (const { directory, env, name } of sites) {
    await expectNpmSuccess(directory, ['run', 'build'], env);
    await writeFile(join(directory, 'dist/preview-identity.txt'), name);
  }
  return { sites, lighthouseEnv };
};

const verifyParallelPlaywright = async (sites: PreviewSite[]) => {
  await Promise.all(sites.map((site) => expectNpmSuccess(site.directory, chromiumE2e, site.env)));
  for (const site of sites) {
    const probe = JSON.parse(await readFile(join(site.directory, 'preview-probe.json'), 'utf8'));
    const expected = `http://127.0.0.1:${site.port}${site.base}`;
    if (probe.url !== expected || probe.identity !== site.name) {
      throw new Error(`Playwright visited ${probe.url} (${probe.identity}), expected ${expected} (${site.name}).`);
    }
  }
};

const lighthouseReportUrls = async (site: PreviewSite) => {
  const reports = (await readdir(join(site.directory, '.lighthouseci'))).filter((name) => /^lhr-.*\.json$/u.test(name));
  return Promise.all(
    reports.map(async (name) => {
      const report = JSON.parse(await readFile(join(site.directory, '.lighthouseci', name), 'utf8'));
      return new URL(report.requestedUrl as string);
    }),
  );
};

const verifyParallelLighthouse = async (sites: PreviewSite[], lighthouseEnv: NodeJS.ProcessEnv) => {
  await Promise.all(
    sites.map((site) => expectNpmSuccess(site.directory, lighthouseCi, { ...site.env, ...lighthouseEnv })),
  );
  for (const site of sites) {
    const visited = await lighthouseReportUrls(site);
    const origin = `http://127.0.0.1:${site.port}`;
    if (visited.length < 1 || visited.some((url) => url.origin !== origin || !url.pathname.startsWith(site.base))) {
      throw new Error(`Lighthouse visited ${visited.join(', ')}, expected ${origin}${site.base}.`);
    }
    if (!visited.some((url) => url.pathname === site.base)) throw new Error(`Lighthouse skipped ${site.base}.`);
  }
  for (const site of sites) await assertPortReleased(site.port);
};

// A server on the IPv4 loopback, the IPv4 wildcard or the IPv6 loopback (a typical macOS
// `localhost` dev server) already owns the port: both checks fail and leave it untouched.
const verifyOccupiedPorts = async (site: PreviewSite, lighthouseEnv: NodeJS.ProcessEnv) => {
  const hosts = ['127.0.0.1', '0.0.0.0', ...((await supportsIpv6Loopback()) ? ['::1'] : [])];
  for (const host of hosts) {
    const requests: string[] = [];
    const unrelated = createServer((request, response) => {
      requests.push(request.url ?? '');
      response.end('unrelated server');
    });
    try {
      const port = await listen(unrelated, 0, host);
      const env = { ...site.env, PLAYWRIGHT_PORT: String(port) };
      await expectNpmFailure(site.directory, chromiumE2e, env, String(port));
      await expectNpmFailure(
        site.directory,
        lighthouseCi,
        { ...env, ...lighthouseEnv },
        'Cannot start the preview server',
      );
      const address = host === '::1' ? `[::1]` : '127.0.0.1';
      if ((await (await fetch(`http://${address}:${port}/`)).text()) !== 'unrelated server') {
        throw new Error(`The unrelated server on ${host} changed.`);
      }
      if (requests.some((path) => path !== '/')) {
        throw new Error(`Checks sent requests to the unrelated server on ${host}: ${requests.join(', ')}`);
      }
    } finally {
      if (unrelated.listening) await closeServer(unrelated);
    }
  }
};

const verifyInvalidPorts = async (site: PreviewSite) => {
  for (const port of ['0', '65536', 'abc']) {
    for (const command of [chromiumE2e, lighthouseCi]) {
      await expectNpmFailure(
        site.directory,
        command,
        { ...site.env, PLAYWRIGHT_PORT: port },
        'PLAYWRIGHT_PORT must be',
      );
    }
  }
};

// Failed checks still stop their preview. The Lighthouse failure comes from an audit (a script
// breaks the zero-script budget), so its server really started first. This edits the artifact.
const verifyFailedRunsReleasePort = async (site: PreviewSite, lighthouseEnv: NodeJS.ProcessEnv) => {
  await expectNpmFailure(
    site.directory,
    [...chromiumE2e, 'preview-probe'],
    { ...site.env, PREVIEW_PROBE_FAIL: '1' },
    'Requested preview probe failure',
  );
  await assertPortReleased(site.port);

  const homepage = join(site.directory, 'dist/index.html');
  await writeFile(join(site.directory, 'dist/budget-breaker.js'), 'document.title = document.title;\n');
  await writeFile(
    homepage,
    (await readFile(homepage, 'utf8')).replace(
      '</body>',
      `<script src="${site.base}budget-breaker.js"></script></body>`,
    ),
  );
  await expectNpmFailure(site.directory, lighthouseCi, { ...site.env, ...lighthouseEnv }, 'Assertion failed.');
  await assertPortReleased(site.port);
};

const testPreviewIsolation = async () => {
  const root = await mkdtemp(join(tmpdir(), 'forge-previews-'));
  try {
    const { sites, lighthouseEnv } = await preparePreviewSites(root);
    const [first] = sites as [PreviewSite, PreviewSite];
    await verifyParallelPlaywright(sites);
    await verifyParallelLighthouse(sites, lighthouseEnv);
    await verifyOccupiedPorts(first, lighthouseEnv);
    await verifyInvalidPorts(first);
    await verifyFailedRunsReleasePort(first, lighthouseEnv);
    console.log('Verified isolated Playwright and Lighthouse previews on parallel ports and a base path.');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'prepare' && process.argv[3]) await prepareTemplate(resolve(process.argv[3]));
  else if (process.argv[2] === 'customization') await testCustomization();
  else if (process.argv[2] === 'previews') await testPreviewIsolation();
  else throw new Error('Usage: node scripts/test-template.ts prepare <new-directory> | customization | previews');
}

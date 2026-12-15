import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'vitest';

// Runs the starter's real npm scripts with recording stand-ins for Astro, Playwright and the
// Lighthouse runner, so command order and the served artifact are observable in milliseconds.
const templateManifest = resolve(import.meta.dirname, '../templates/default/package.json');

const stubs = {
  'node_modules/.bin/astro': `#!/bin/sh
echo "astro $*" >> calls.log
if [ "$1" = build ]; then
  [ -f break-build ] && exit 1
  mkdir -p dist && cp src/page.txt dist/index.html
fi
`,
  'node_modules/.bin/playwright': `#!/bin/sh
echo "playwright $* saw:$(cat dist/index.html 2>/dev/null || echo missing)" >> calls.log
`,
  'scripts/run-lighthouse.ts': `import { appendFileSync, existsSync, readFileSync } from 'node:fs';
const page = existsSync('dist/index.html') ? readFileSync('dist/index.html', 'utf8') : 'missing';
appendFileSync('calls.log', \`lighthouse saw:\${page}\\n\`);
`,
};

let site: string;

const run = (script: string, ...args: string[]) =>
  spawnSync('npm', ['run', '--silent', script, ...(args.length > 0 ? ['--', ...args] : [])], {
    cwd: site,
    encoding: 'utf8',
  });
const calls = () => readFileSync(join(site, 'calls.log'), 'utf8').trim().split('\n');
const editPage = (content: string) => writeFileSync(join(site, 'src/page.txt'), content);

beforeEach(() => {
  site = mkdtempSync(join(tmpdir(), 'forge-build-freshness-'));
  writeFileSync(join(site, 'package.json'), readFileSync(templateManifest));
  for (const [path, content] of Object.entries(stubs)) {
    mkdirSync(join(site, path, '..'), { recursive: true });
    writeFileSync(join(site, path), content);
    chmodSync(join(site, path), 0o755);
  }
  mkdirSync(join(site, 'src'));
  writeFileSync(join(site, 'calls.log'), '');
});
afterEach(() => rmSync(site, { recursive: true, force: true }));

describe('standalone browser checks', () => {
  test.each([
    ['test:e2e', 'playwright test'],
    ['test:a11y', 'playwright test tests/accessibility.spec.ts'],
    ['lighthouse:ci', 'lighthouse'],
  ])('%s builds the edited page from a clean checkout before checking it', (script, check) => {
    editPage('first edit');
    expect(run(script).status).toBe(0);
    expect(calls()).toEqual(['astro build', `${check} saw:first edit`]);

    editPage('second edit');
    expect(run(script).status).toBe(0);
    expect(calls().slice(2)).toEqual(['astro build', `${check} saw:second edit`]);
  });

  test.each(['test:e2e', 'test:a11y', 'lighthouse:ci'])(
    '%s fails without checking stale output when the build fails',
    (script) => {
      editPage('stale page');
      expect(run(script).status).toBe(0);
      writeFileSync(join(site, 'break-build'), '');
      editPage('edit that fails to build');

      expect(run(script).status).not.toBe(0);
      expect(calls().slice(2)).toEqual(['astro build']);
    },
  );

  test('passes Playwright arguments through to the browser run after building', () => {
    editPage('page');
    expect(run('test:e2e', '--project=chromium', 'routes.spec.ts').status).toBe(0);
    expect(calls()).toEqual(['astro build', 'playwright test --project=chromium routes.spec.ts saw:page']);
  });
});

describe('checks of a prebuilt artifact', () => {
  test.each([
    ['test:e2e:prebuilt', 'playwright test'],
    ['lighthouse:ci:prebuilt', 'lighthouse'],
  ])('%s checks the existing artifact without rebuilding or changing it', (script, check) => {
    mkdirSync(join(site, 'dist'));
    writeFileSync(join(site, 'dist/index.html'), 'artifact from CI');
    editPage('newer source edit');

    expect(run(script).status).toBe(0);
    expect(calls()).toEqual([`${check} saw:artifact from CI`]);
    expect(readFileSync(join(site, 'dist/index.html'), 'utf8')).toBe('artifact from CI');
  });

  test('the aggregate quality run builds once and checks that build', () => {
    const manifest = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    // Only the build-related tail of quality matters here; the static checks have their own tests.
    manifest.scripts['quality:core'] = 'npm run build';
    writeFileSync(join(site, 'package.json'), JSON.stringify(manifest));
    editPage('quality page');

    expect(run('quality').status).toBe(0);
    expect(calls()).toEqual(['astro build', 'playwright test saw:quality page', 'lighthouse saw:quality page']);
  });

  test('deployment smoke checks neither build nor preview locally', () => {
    expect(run('test:smoke').status).toBe(0);
    expect(calls()).toEqual(['playwright test --config playwright.smoke.config.ts saw:missing']);
  });
});

// Browser check for generated theme setups: each representative site builds and passes its own shipped
// theme and accessibility specs in Chromium. Dependencies are installed once and shared by every site.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { lighthouseChromeEnv } from '../../../scripts/test-template.ts';
import { verifyCatppuccinSchemeAddition } from './theme-sites/catppuccin.ts';
import {
  verifyCustomPaletteReplacement,
  verifyCustomSchemeAddition,
  verifyCustomSchemeRemoval,
} from './theme-sites/custom.ts';

type ThemeSite = {
  /** Unique site directory name. */
  name: string;
  starter: 'default' | 'minimal';
  /** Theme flags passed to create-forge. */
  args: string[];
  /** Run Lighthouse against the built site as well. */
  lighthouse?: boolean;
  /** Extra checks against the generated site after its specs pass. */
  verify?: (site: string, context: ThemeSiteContext) => void;
};
export type ThemeSiteContext = { npm: typeof npm; expectPass: typeof expectPass; siteScript: typeof siteScript };

// Keep one entry per line so presets can add sites independently.
const sites: ThemeSite[] = [
  {
    name: 'catppuccin-light-minimal',
    starter: 'minimal',
    args: ['--color-scheme', 'light'],
    verify: verifyCatppuccinSchemeAddition('light'),
  },
  {
    name: 'catppuccin-dark-default',
    starter: 'default',
    args: ['--theme', 'catppuccin', '--color-scheme', 'dark'],
    verify: verifyCatppuccinSchemeAddition('dark'),
  },
  {
    name: 'custom-system-default',
    starter: 'default',
    args: ['--theme', 'custom'],
    lighthouse: true,
    verify: (site, context) => {
      verifyCustomPaletteReplacement(site, context);
      verifyCustomSchemeRemoval(site, context);
    },
  },
  {
    name: 'custom-light-minimal',
    starter: 'minimal',
    args: ['--theme', 'custom', '--color-scheme', 'light'],
    verify: verifyCustomSchemeAddition('light'),
  },
  {
    name: 'custom-dark-default',
    starter: 'default',
    args: ['--theme', 'custom', '--color-scheme', 'dark'],
    verify: verifyCustomSchemeAddition('dark'),
  },
];

const packageDirectory = resolve(import.meta.dirname, '..');
const root = resolve(packageDirectory, '../..');
const fixture = mkdtempSync(join(tmpdir(), 'forge-generated-themes-'));

const npm = (cwd: string, ...args: string[]) =>
  execFileSync('npm', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const siteScript = (site: string, script: string, args: string[] = []) => {
  const result = spawnSync('npm', ['run', script, ...(args.length > 0 ? ['--', ...args] : [])], {
    cwd: site,
    encoding: 'utf8',
    env: { ...process.env, LHCI_COLLECT__NUMBER_OF_RUNS: '1' },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
};
const expectPass = (result: { status: number | null; output: string }, label: string) =>
  assert.equal(result.status, 0, `${label} failed:\n${result.output}`);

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
  const createForge = (...args: string[]) =>
    execFileSync(join(fixture, 'node_modules/.bin/create-forge'), [...args, '--yes', '--no-git'], {
      cwd: fixture,
      stdio: ['ignore', 'pipe', 'inherit'],
    });

  // The default starter's dependencies are a superset of the minimal starter's and of every theme setup's.
  const dependencies = join(fixture, 'dependencies');
  createForge(dependencies, '--starter', 'default');
  npm(
    dependencies,
    'exec',
    '--',
    'playwright',
    'install',
    ...(process.env.GITHUB_ACTIONS ? ['--with-deps'] : []),
    'chromium',
  );
  Object.assign(process.env, lighthouseChromeEnv(dependencies));

  for (const { name, starter, args, lighthouse, verify } of sites) {
    const site = join(fixture, name);
    createForge(site, '--starter', starter, '--no-install', ...args);
    symlinkSync(join(dependencies, 'node_modules'), join(site, 'node_modules'), 'junction');
    npm(site, 'run', 'build');
    expectPass(
      siteScript(site, 'test:e2e:prebuilt', [
        '--project=chromium',
        'tests/theme.spec.ts',
        'tests/accessibility.spec.ts',
      ]),
      `${name} theme and accessibility specs`,
    );
    if (lighthouse) expectPass(siteScript(site, 'lighthouse:ci:prebuilt'), `${name} lighthouse:ci:prebuilt`);
    verify?.(site, { npm, expectPass, siteScript });
    console.log(`${name}: theme and accessibility specs passed in Chromium${lighthouse ? ' with Lighthouse' : ''}.`);
  }
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

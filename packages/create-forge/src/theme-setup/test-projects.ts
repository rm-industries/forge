import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll } from 'vitest';

import { copyMinimalTemplate } from '../../scripts/copy-minimal-template.ts';
import { applyThemeSetup, themeExclusions } from '../theme-setup.ts';
import type { ThemeSetup } from './shared.ts';

export const starters = ['default', 'minimal'] as const;
export type Starter = (typeof starters)[number];

const canonicalTemplate = fileURLToPath(new URL('../../../../templates/default', import.meta.url));
/** Local install and build output that the package build does not copy. */
const unpackaged = new Set([
  '.astro',
  '.lighthouseci',
  'coverage',
  'dist',
  'node_modules',
  'package-lock.json',
  'playwright-report',
  'test-results',
]);

/**
 * Registers hooks that package both starters into a temporary fixture, as the package build does, and returns a
 * generator for theme setups of them. Read `packaged` inside tests or hooks, after the fixture exists.
 */
export const usePackagedStarters = (prefix: string) => {
  const packaged: Record<Starter, string> = { default: '', minimal: '' };
  let fixture = '';

  beforeAll(async () => {
    fixture = await mkdtemp(join(tmpdir(), `${prefix}-`));
    packaged.default = join(fixture, 'default');
    packaged.minimal = join(fixture, 'minimal');
    await cp(canonicalTemplate, packaged.default, {
      recursive: true,
      filter: (path) => !unpackaged.has(basename(path)),
    });
    await copyMinimalTemplate(packaged.default, packaged.minimal);
  });

  afterAll(async () => {
    await rm(fixture, { recursive: true, force: true });
  });

  /** Copies a packaged starter without the setup's exclusions, as materialization does, then applies the setup. */
  const generate = async (starter: Starter, setup: ThemeSetup) => {
    const source = packaged[starter];
    const excluded = new Set(themeExclusions(setup));
    const project = await mkdtemp(join(fixture, `${starter}-${setup.theme}-${setup.colorScheme}-`));
    await cp(source, project, {
      recursive: true,
      filter: (path) => !excluded.has(relative(source, path).split(sep).join('/')),
    });
    await applyThemeSetup(project, setup);
    return project;
  };

  return { packaged, generate };
};

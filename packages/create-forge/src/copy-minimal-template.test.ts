import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';
import { parse } from 'yaml';

import { copyMinimalTemplate } from '../scripts/copy-minimal-template.ts';

test('minimal packaging preserves unrelated configuration and accepts compact SEO props', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'forge-minimal-test-'));
  const source = join(fixture, 'default');
  const minimal = join(fixture, 'minimal');
  const defaults = fileURLToPath(new URL('../../../templates/default', import.meta.url));
  try {
    await cp(defaults, source, {
      recursive: true,
      filter: (path) =>
        !['.astro', '.lighthouseci', 'coverage', 'dist', 'node_modules', 'playwright-report', 'test-results'].includes(
          basename(path),
        ),
    });

    const sitePath = 'src/config/site.ts';
    const extraExport = 'export const footer = site.author;';
    const site = await readFile(join(source, sitePath), 'utf8');
    await writeFile(join(source, sitePath), `${site}\n${extraExport}\n`);

    const coveragePath = 'vitest.config.ts';
    const extraCoverage = "'src/components/**/*.ts'";
    const coverage = await readFile(join(source, coveragePath), 'utf8');
    await writeFile(
      join(source, coveragePath),
      coverage.replace("'src/themes/site-theme.ts',", `'src/themes/site-theme.ts',\n        ${extraCoverage},`),
    );

    const seoPath = 'src/components/seo/SeoHead.astro';
    const seo = await readFile(join(source, seoPath), 'utf8');
    await writeFile(
      join(source, seoPath),
      seo.replace(
        /const \{[^{}]+\} = Astro\.props;/u,
        "const {title, description = site.description, canonicalPath, type = 'website', publishedTime} = Astro.props;",
      ),
    );

    await copyMinimalTemplate(source, minimal);

    const minimalSite = await readFile(join(minimal, sitePath), 'utf8');
    expect(minimalSite).toContain(extraExport);
    expect(minimalSite).not.toMatch(/cmsPublishing|cmsBranding/u);
    const minimalCoverage = await readFile(join(minimal, coveragePath), 'utf8');
    expect(minimalCoverage).toContain(extraCoverage);
    expect(minimalCoverage).not.toContain('src/content.config.ts');
    const minimalSeo = await readFile(join(minimal, seoPath), 'utf8');
    expect(minimalSeo).toMatch(/canonicalPath\s*\}\s*= Astro\.props;/u);
    expect(minimalSeo).not.toContain('publishedTime');

    const files = await readdir(minimal, { recursive: true, withFileTypes: true });
    const collectionReferences = [];
    for (const file of files.filter((entry) => entry.isFile())) {
      const path = join(file.parentPath, file.name);
      if (/astro:content|getCollection/u.test(await readFile(path, 'utf8'))) collectionReferences.push(path);
    }
    expect(collectionReferences).toEqual([]);

    // Collection testing and validation add no packages: the minimal manifest keeps exactly these.
    const manifest = JSON.parse(await readFile(join(minimal, 'package.json'), 'utf8')) as Record<
      'dependencies' | 'devDependencies',
      Record<string, string>
    >;
    expect(Object.keys(manifest.dependencies).toSorted()).toEqual([
      '@astrojs/sitemap',
      '@fontsource/fira-sans',
      'astro',
    ]);
    expect(Object.keys(manifest.devDependencies).toSorted()).toEqual([
      '@astrojs/check',
      '@axe-core/playwright',
      '@catppuccin/daisyui',
      '@catppuccin/palette',
      '@lhci/cli',
      '@playwright/test',
      '@tailwindcss/vite',
      '@vitest/coverage-v8',
      'audit-ci',
      'cspell',
      'daisyui',
      'knip',
      'markdownlint-cli2',
      'oxfmt',
      'oxlint',
      'parse5',
      'schema-dts',
      'stylelint',
      'stylelint-config-standard',
      'tailwindcss',
      'typescript',
      'vitest',
    ]);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

type DependabotUpdate = {
  'package-ecosystem': string;
  ignore?: Array<{ 'dependency-name': string; 'update-types'?: string[]; versions?: string[] }>;
  groups?: Record<string, { 'dependency-type'?: string; 'update-types'?: string[] }>;
};

test('both starters defer only routine TypeScript major updates', async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'forge-typescript-policy-test-'));
  const defaults = join(fixture, 'default');
  const minimal = join(fixture, 'minimal');
  const typescriptMajor = { 'dependency-name': 'typescript', 'update-types': ['version-update:semver-major'] };
  const formatterPolicy = (name: string) => ({
    'dependency-name': name,
    'update-types': ['version-update:semver-major', 'version-update:semver-minor', 'version-update:semver-patch'],
  });
  try {
    await cp(fileURLToPath(new URL('../../../templates/default', import.meta.url)), defaults, {
      recursive: true,
      filter: (path) => basename(path) !== 'node_modules',
    });
    await copyMinimalTemplate(defaults, minimal);
    const starters = { default: defaults, minimal };
    // Keyed by starter, so a failure names the starter that broke the policy.
    const observed: Record<string, unknown> = {};
    for (const [starter, directory] of Object.entries(starters)) {
      const { updates } = parse(await readFile(join(directory, '.github', 'dependabot.yml'), 'utf8')) as {
        updates: DependabotUpdate[];
      };
      const npm = updates.find((update) => update['package-ecosystem'] === 'npm')!;
      const manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
      const guide = await readFile(join(directory, 'docs', 'guides', 'quality-and-troubleshooting.md'), 'utf8');
      observed[starter] = {
        typescriptRules: (npm.ignore ?? []).filter((rule) => ['typescript', '*'].includes(rule['dependency-name'])),
        // Minor and patch TypeScript updates keep flowing through the development group.
        developmentGroup: npm.groups?.['development-dependencies'],
        otherIgnores: updates.filter((update) => update !== npm).map((update) => update.ignore),
        typescriptRange: /^\^\d+\./u.test(manifest.devDependencies.typescript),
        upgradeGuide: guide.includes('## Upgrade TypeScript'),
      };
    }
    const expected = {
      typescriptRules: [typescriptMajor],
      developmentGroup: { 'dependency-type': 'development', 'update-types': ['minor', 'patch'] },
      otherIgnores: expect.toSatisfy((ignores: unknown[]) => ignores.every((ignore) => ignore === undefined)),
      typescriptRange: true,
      upgradeGuide: true,
    };
    expect(observed).toEqual({ default: expected, minimal: expected });

    const defaultPolicy = parse(await readFile(join(defaults, '.github', 'dependabot.yml'), 'utf8')) as {
      updates: DependabotUpdate[];
    };
    expect(defaultPolicy.updates.find((update) => update['package-ecosystem'] === 'npm')!.ignore).toEqual([
      typescriptMajor,
      formatterPolicy('oxfmt'),
      formatterPolicy('@rm-industries/browser-oxfmt'),
    ]);
    const minimalPolicy = parse(await readFile(join(minimal, '.github', 'dependabot.yml'), 'utf8')) as {
      updates: DependabotUpdate[];
    };
    expect(minimalPolicy.updates.find((update) => update['package-ecosystem'] === 'npm')!.ignore).toEqual([
      typescriptMajor,
    ]);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

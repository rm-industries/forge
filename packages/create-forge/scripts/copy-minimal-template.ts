import { cp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { format } from 'oxfmt';

import templateFormatting from '../../../templates/default/oxfmt.config.ts';

const omittedPaths = [
  'docs/guides/content-and-cms.md',
  'scripts/sveltia-formatter.ts',
  'scripts/sveltia-formatter.test.ts',
  'src/components/navigation/Pagination.astro',
  'src/components/ui/Card.astro',
  'src/config/content-models',
  'src/config/publisher.ts',
  'src/config/publisher.test.ts',
  'src/content',
  'src/content.config.ts',
  'src/content.config.test.ts',
  'src/integrations/sveltia',
  'src/lib/articles.ts',
  'src/lib/articles.test.ts',
  'src/pages/about.astro',
  'src/pages/admin',
  'src/pages/articles',
  'src/pages/rss.xml.ts',
  'tests/cms-formatting.spec.ts',
];

const overlay = fileURLToPath(new URL('../starter-minimal/', import.meta.url));

export async function copyMinimalTemplate(defaultDirectory: string, directory: string) {
  await rm(directory, { recursive: true, force: true });
  await cp(defaultDirectory, directory, { recursive: true });
  for (const path of omittedPaths) await rm(join(directory, path), { recursive: true });
  await cp(overlay, directory, { recursive: true });
  for (const path of ['README.md', 'AGENTS.md', 'docs/guides/getting-started.md']) {
    await rename(join(directory, `${path}.template`), join(directory, path));
  }

  // Keep shared files in the default template. Fail packaging if an edit makes a
  // starter-specific fragment unrecognizable, so it cannot leak into the preset.
  const edit = async (path: string, edits: Array<[string | RegExp, string?]>) => {
    const file = join(directory, path);
    let source = await readFile(file, 'utf8');
    for (const [fragment, replacement = ''] of edits) {
      const updated = source.replace(fragment, replacement);
      if (updated === source) throw new Error(`Minimal starter cannot customize ${path}: ${fragment}`);
      source = updated;
    }
    await writeFile(file, source);
  };

  const manifestPath = join(directory, 'package.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  for (const name of [
    '@astrojs/rss',
    '@fontsource/fira-code',
    '@rm-industries/browser-oxfmt',
    '@rm-industries/content-model',
    '@sveltia/cms',
  ]) {
    delete manifest.dependencies[name];
  }
  delete manifest.devDependencies['@tailwindcss/typography'];
  await writeFile(manifestPath, `${JSON.stringify(manifest, undefined, 2)}\n`);

  await edit('.github/dependabot.yml', [
    [/^    # Update these packages together[^\n]*\n[\s\S]*?(?=^    schedule:)/mu],
    ["        exclude-patterns:\n          - '@sveltia/cms'\n"],
  ]);
  await edit('astro.config.ts', [
    ["import { sveltiaFormatter } from './scripts/sveltia-formatter';\n"],
    ['sveltiaFormatter(), '],
  ]);
  await edit('src/config/site.ts', [
    [/  navigation: \[\n[\s\S]*?^  \],/mu, "  navigation: [{ label: 'Home', href: '/' }],"],
    [/\n^export const cmsPublishing:[^\n]*\n(?:  [^\n]*\n)*^\};\n/mu],
    [/\n^export const cmsBranding = Object\.freeze\(\{\n(?:  [^\n]*\n)*^\}\);\n/mu],
  ]);
  await edit('src/config/site.test.ts', [
    ['cmsBranding, '],
    ['defineSiteConfig, site,', 'defineSiteConfig,'],
    [/test\('derives CMS branding[\s\S]*?^\}\);\n\n/mu],
    ['/articles/_astro/', '/_astro/'],
  ]);
  await edit('src/layouts/BaseLayout.astro', [
    [/  type\?: 'article' \| 'website';\n  publishedTime\?: string;\n/u],
    [', type, publishedTime'],
    [' {type} {publishedTime}'],
  ]);
  await edit('src/components/seo/SeoHead.astro', [
    ["import { getPublisherDetails } from '../../config/publisher';\n"],
    ['await getPublisherDetails()', '{}'],
    [/  type\?: 'article' \| 'website';\n  publishedTime\?: string;\n/u],
    [
      /(const\s*\{[^{}]*?),\s*type\s*=\s*'website'\s*,\s*publishedTime(?=\s*(?:,[^{}]*)?\}\s*=\s*Astro\.props\b)/u,
      '$1',
    ],
    [/^<link rel="alternate" type="application\/rss\+xml"[^\n]*\n/mu],
    ['content={type}', 'content="website"'],
    [/^\{publishedTime &&[^\n]*\n/mu],
  ]);
  await edit('src/styles/global.css', [
    [/^@import '@fontsource\/fira-code\/.*\n/gmu],
    ["@plugin '@tailwindcss/typography';\n"],
    [/^  --font-mono:.*\n/mu],
    [/\.prose \{[\s\S]*?\.prose a \{[^}]*\}\n\n/u],
  ]);
  const requiredOutputs = "['404.html', 'index.html', 'robots.txt', 'site.webmanifest', 'sitemap-index.xml'] as const";
  await edit('scripts/validate-build.ts', [
    [/const requiredOutputPaths = \[\n[\s\S]*?\] as const/u, `const requiredOutputPaths = ${requiredOutputs}`],
  ]);
  await edit('scripts/validate-build.test.ts', [
    [/const requiredPaths = \[\n[\s\S]*?\] as const/u, `const requiredPaths = ${requiredOutputs}`],
    [/^  test\('accepts replaced starter routes and articles'[\s\S]*?^  \}\);\n\n/mu],
    ["join(fixture, 'rss.xml')", "join(fixture, 'index.html')"],
    ["rejects.toThrow('rss.xml')", "rejects.toThrow('index.html')"],
  ]);
  await edit('tests/routes.spec.ts', [
    [
      "[...publicRoutes.filter((path) => path !== '/does-not-exist/'), '/admin/']",
      "publicRoutes.filter((path) => path !== '/does-not-exist/')",
    ],
    [/test\('serves the content manager[\s\S]*?^\}\);\n\n/mu],
    ['serves feed, crawler,', 'serves crawler,'],
    [/  const feed = [^\n]*\n  expect\(feed.ok\(\)\).toBe\(true\);\n\n/u],
  ]);
  await edit('tests/pages.ts', [[" && path !== 'admin/index.html'"]]);
  await edit('scripts/run-lighthouse.ts', [[" && !path.startsWith('admin/')"]]);
  await edit('scripts/run-lighthouse.test.ts', [["      'admin/index.html',\n"], ["url.includes('/admin/') || "]]);
  const coverageConfig = 'vitest.config.ts';
  await edit(coverageConfig, [["        'src/content.config.ts',\n"]]);
  const coveragePath = join(directory, coverageConfig);
  const formattedCoverage = await format(coveragePath, await readFile(coveragePath, 'utf8'), {
    ...templateFormatting,
    printWidth: 120,
  });
  if (formattedCoverage.errors.length) throw new Error('Cannot format minimal starter coverage configuration.');
  await writeFile(coveragePath, formattedCoverage.code);
  await edit('cspell.config.ts', [["    'Sveltia',\n"]]);
  await edit('docs/github-pages.md', [
    [
      'assets, the RSS feed, the web manifest, and CMS branding use the same path.',
      'assets and the web manifest use the same path.',
    ],
  ]);
  await edit('docs/accessibility-checklist.md', [
    [
      /This checklist records[\s\S]*?## Manual checks/u,
      'Repeat this review after changing content, navigation, themes, components, or\ninteractive behavior. Record the date, browsers, viewport sizes, input methods,\nresults, and linked issues.\n\n## Manual checks',
    ],
    [/- \[x\]/gu, '- [ ]'],
    [/The content manager startup[\s\S]*?## Automated companion checks/u, '## Automated companion checks'],
  ]);
  await edit('docs/performance-budget.md', [
    [
      /- `\/` represents[\s\S]*?## Category thresholds/u,
      'Lighthouse audits the homepage at `/`. The custom 404 page is covered by\nbrowser and accessibility tests.\n\n## Category thresholds',
    ],
    [/The 2026-08-30 baseline[\s\S]*?The total budget/u, 'The total budget'],
    [
      /\| Resource \| Maximum bytes[\s\S]*?125,000[^\n]*\n/u,
      [
        '| Resource | Maximum bytes | Rationale                                       |',
        '| -------- | ------------: | ----------------------------------------------- |',
        '| Script   |             0 | The public template ships no client JavaScript. |',
        '| Total    |       125,000 | Caps total transfer for the homepage.           |',
        '',
      ].join('\n'),
    ],
  ]);
  await edit('docs/guides/themes-and-accessibility.md', [
    [
      'After changing a theme, inspect text, links, controls, focus indicators, code,\ncards, and article typography in both color schemes. Then run:',
      'After changing a theme, inspect text, links, controls, and focus indicators\nin both color schemes. Then run the checks below.',
    ],
    [
      /Fira Sans and Fira Code[\s\S]*?Run `npm run build`/u,
      'Fira Sans is installed through Fontsource and imported by\n`src/styles/global.css`. To replace it, update the package, the imports, and\nthe `--font-sans` value. Import only the weights the site uses.\n\nRun `npm run build`',
    ],
    ['- Use `navigation/Pagination.astro` only with real previous and next routes.\n'],
    [
      '- Use the shared container and card primitives before creating a new variant.',
      '- Use the shared container for page layout.',
    ],
    [/The CMS interface[\s\S]*?See the/u, 'See the'],
  ]);
  await edit('docs/guides/quality-and-troubleshooting.md', [
    [
      'Check content front matter, import paths, component props, and the shared content\nmodel before changing compiler settings.',
      'Check import paths and component props before changing compiler settings.',
    ],
    [/4\. keep Sveltia[^\n]*\n5\.(.*\n)6\./u, '4.$1' + '5.'],
    [/Do not widen `@rm-industries\/content-model`[\s\S]*?High-severity/u, 'High-severity'],
    ['in `audit-ci.jsonc` and\n`docs/performance-budget.md`. Review', 'in\n`audit-ci.jsonc`. Review'],
  ]);
}

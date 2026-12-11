import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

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
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

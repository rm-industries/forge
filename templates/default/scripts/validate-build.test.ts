import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, test, vi } from 'vitest';

import { validateBuild } from './validate-build';

const requiredPaths = [
  '404.html',
  'about/index.html',
  'admin/index.html',
  'articles/accessible-by-default/index.html',
  'articles/content-that-travels-well/index.html',
  'articles/designing-a-calm-starting-point/index.html',
  'articles/index.html',
  'index.html',
  'robots.txt',
  'rss.xml',
  'site.webmanifest',
  'sitemap-index.xml',
] as const;

const root = 'https://example.org/site/';
const publisher = { '@id': root + '#publisher' };
const website = { '@id': root + '#website' };
const page = (url = root, extra: object[] = []) => {
  const graph = [
    { ...publisher, '@type': 'Organization', name: 'Forge', url: root, logo: root + 'logo.png' },
    { ...website, '@type': 'WebSite', name: 'Forge', url: root, publisher: { ...publisher, '@type': 'Organization' } },
    { '@id': url + '#webpage', '@type': 'WebPage', name: 'Page', url, isPartOf: website },
    ...extra,
  ];
  return `<link rel="canonical" href="${url}"><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph })}</script>`;
};

const fixtures: string[] = [];

const createFixture = async () => {
  const fixture = await mkdtemp(join(tmpdir(), 'forge-build-output-'));
  fixtures.push(fixture);
  for (const path of requiredPaths) {
    const output = join(fixture, path);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, path.endsWith('.html') ? page() : 'Forge\n');
  }
  return fixture;
};

afterEach(async () => {
  vi.unstubAllEnvs(); // cspell:ignore unstub
  await Promise.all(fixtures.splice(0).map((fixture) => rm(fixture, { recursive: true, force: true })));
});

describe('generated build validation', () => {
  const hidden = '<meta name="robots" content="noindex, nofollow">';
  const staging = async () => {
    vi.stubEnv('FORGE_CMS', 'false');
    vi.stubEnv('FORGE_INDEXABLE', 'false');
    const fixture = await createFixture();
    for (const path of requiredPaths) {
      if (path.endsWith('.html')) await writeFile(join(fixture, path), hidden);
    }
    await rm(join(fixture, 'admin'), { recursive: true, force: true });
    await rm(join(fixture, 'sitemap-index.xml'));
    await writeFile(join(fixture, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
    return fixture;
  };

  test('accepts restricted output', async () => {
    await expect(validateBuild(await staging())).resolves.toBeUndefined();
  });

  test.each([
    ['index.html', page()],
    ['404.html', ''],
    ['nested/page.html', '<meta name="robots" content="noindex">'],
    ['story.html', hidden + page()],
    ['links.html', hidden + '<link rel="sitemap" href="/sitemap.xml">'],
    ['robots.txt', 'User-agent: *\nAllow: /'],
    ['robots.txt', 'User-agent: *\nDisallow: /\nSitemap: /sitemap.xml'],
    ['sitemap-0.xml', ''],
    ['admin/index.html', hidden],
    ['admin/formatter/engine.wasm', '\0'],
    ['_astro/index.js', 'const path = "/admin/formatter";'],
  ])('rejects prohibited output in %s', async (path, content) => {
    const fixture = await staging();
    const output = join(fixture, path);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, content);
    await expect(validateBuild(fixture)).rejects.toThrow(path);
  });

  test.each(['FORGE_CMS', 'FORGE_INDEXABLE'])('rejects invalid %s values', async (name) => {
    vi.stubEnv(name, 'no');
    await expect(validateBuild(await createFixture())).rejects.toThrow(name);
  });

  test('accepts the complete neutral output fixture', async () => {
    await expect(validateBuild(await createFixture())).resolves.toBeUndefined();
  });

  test('accepts replaced starter routes and articles', async () => {
    const fixture = await createFixture();
    await rm(join(fixture, 'about'), { recursive: true });
    await rm(join(fixture, 'articles'), { recursive: true });
    await mkdir(join(fixture, 'work'));
    await writeFile(join(fixture, 'work/index.html'), page());
    await expect(validateBuild(fixture)).resolves.toBeUndefined();
  });

  test.each([
    ['', 'exactly one'],
    ['<script type="application/ld+json">{</script>', 'invalid JSON'],
    ['<script type="application/ld+json">{}</script>'.repeat(2), 'exactly one'],
  ])('rejects invalid JSON-LD markup %s', async (markup, message) => {
    const fixture = await createFixture();
    await writeFile(join(fixture, 'index.html'), markup);
    await expect(validateBuild(fixture)).rejects.toThrow(`index.html: ${message}`);
  });

  test('skips non-indexable output', async () => {
    const fixture = await createFixture();
    await writeFile(join(fixture, '404.html'), '');
    await mkdir(join(fixture, 'admin'), { recursive: true });
    await writeFile(join(fixture, 'admin/index.html'), '');
    await writeFile(join(fixture, 'hidden.html'), '<meta content="NOINDEX, follow" name="robots">');
    await expect(validateBuild(fixture)).resolves.toBeUndefined();
  });

  test.each([
    [page().replace('href="https:', 'href="http:'), 'canonical'],
    [page().replace('"logo"', '"other"'), 'logo'],
    [page().replace('#publisher', '#other'), 'publisher'],
    [page().replace('Organization', 'Product'), 'publisher'],
    [page().replace('"isPartOf"', '"breadcrumb":{"@id":"https://example.org/#absent"},"isPartOf"'), 'breadcrumb'],
    [page().replace('WebSite', 'Other'), 'WebSite'],
    [page().replace('WebPage', 'ProfilePage'), 'mainEntity'],
    [page().replace('"name":"Forge"', '"name":""'), 'name'],
    [page(root, [{ '@type': 'BreadcrumbList', '@id': root + '#breadcrumb' }]), 'itemListElement'],
  ])('rejects a broken graph %#', async (markup, message) => {
    const fixture = await createFixture();
    await writeFile(join(fixture, 'index.html'), markup);
    await expect(validateBuild(fixture)).rejects.toThrow(message);
  });

  test('checks article fields and canonical URL alongside extension nodes', async () => {
    const fixture = await createFixture();
    const output = join(fixture, 'story.html');
    const url = root + 'story/';
    const article = {
      '@type': 'BlogPosting',
      '@id': url + '#article',
      url,
      headline: 'A story',
      description: 'Our first story',
      image: root + 'story.jpg',
      datePublished: '2026-01-01',
      dateModified: '2026-01-02',
      author: publisher,
      publisher,
      mainEntityOfPage: { '@id': url + '#webpage' },
    };
    await writeFile(output, page(url, [article, { '@type': 'Service', name: 'Design' }]));
    await expect(validateBuild(fixture)).resolves.toBeUndefined();
    for (const key of ['headline', 'datePublished', 'author', 'image']) {
      await writeFile(output, page(url, [{ ...article, [key]: undefined }]));
      await expect(validateBuild(fixture)).rejects.toThrow(key);
    }
    await writeFile(output, page(url, [{ ...article, url: root }]));
    await expect(validateBuild(fixture)).rejects.toThrow('canonical');
    await writeFile(output, '<meta property="og:type" content="article">' + page(url));
    await expect(validateBuild(fixture)).rejects.toThrow('BlogPosting');
  });

  test('reports a missing required output path', async () => {
    const fixture = await createFixture();
    await rm(join(fixture, 'rss.xml'));
    await expect(validateBuild(fixture)).rejects.toThrow('rss.xml');
  });

  test('rejects unresolved generator tokens', async () => {
    const fixture = await createFixture();
    const unresolvedToken = '__FORGE_' + 'SITE_NAME__';
    await writeFile(join(fixture, 'index.html'), `<p>${unresolvedToken}</p>`);
    await expect(validateBuild(fixture)).rejects.toThrow(unresolvedToken);
  });
});

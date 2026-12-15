import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'astro/zod';
import { parse, serialize } from 'parse5';

import { deployment } from './deployment.ts';

const requiredOutputPaths = ['404.html', 'index.html', 'robots.txt', 'rss.xml', 'site.webmanifest'] as const;

const forbiddenOutputPatterns = [/__FORGE_[A-Z0-9_]+__/u, /FORGE_[A-Z0-9_]+_PLACEHOLDER/u] as const;

const listFiles = async (directory: string, root = directory): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(path, root)));
    if (entry.isFile()) files.push(relative(root, path));
  }

  return files;
};

const nonEmpty = z.string().trim().min(1);
const reference = z.object({ '@id': z.httpUrl() });
const graphSchema = z.object({
  '@context': z.literal('https://schema.org'),
  '@graph': z.array(z.looseObject({ '@type': nonEmpty })),
});

const validateGraph = (data: unknown, canonical: string | undefined, isArticle: boolean) => {
  const nodes = graphSchema.parse(data)['@graph'];
  if (!canonical || !URL.canParse(canonical)) throw new Error('Missing or invalid canonical link');
  const websites = nodes.filter((node) => node['@type'] === 'WebSite');
  const pages = nodes.filter((node) => ['WebPage', 'ProfilePage'].includes(node['@type']));
  if (websites.length !== 1 || pages.length !== 1)
    throw new Error('Expected one WebSite and one WebPage or ProfilePage');
  const site = z
    .object({
      '@id': z.httpUrl(),
      name: nonEmpty,
      url: z.httpUrl(),
      publisher: reference.extend({ '@type': nonEmpty }),
    })
    .parse(websites[0]);
  const publishers = nodes.filter((node) => node['@id'] === site.publisher['@id']);
  if (publishers.length !== 1) throw new Error('WebSite must reference exactly one publisher');
  const publisher = publishers[0];
  if (publisher['@type'] !== site.publisher['@type']) throw new Error('WebSite publisher type mismatch');
  const imageField = publisher['@type'] === 'Person' ? 'image' : 'logo';
  z.object({ name: nonEmpty, url: z.literal(site.url), [imageField]: z.httpUrl() }).parse(publisher);
  const page = pages[0];
  if (page.url !== canonical || page['@id'] !== canonical + '#webpage')
    throw new Error('Page must match the canonical URL');
  z.object({ name: nonEmpty, isPartOf: z.object({ '@id': z.literal(site['@id']) }) }).parse(page);
  if (page['@type'] === 'ProfilePage')
    z.object({ mainEntity: z.object({ '@id': z.literal(site.publisher['@id']) }) }).parse(page);

  if (page.breadcrumb !== undefined) {
    const breadcrumb = reference.parse(page.breadcrumb);
    if (!nodes.some((node) => node['@type'] === 'BreadcrumbList' && node['@id'] === breadcrumb['@id']))
      throw new Error('Page breadcrumb must reference a BreadcrumbList');
  }

  const articles = nodes.filter((node) => node['@type'] === 'BlogPosting');
  if (articles.length > 1 || (isArticle && !articles.length))
    throw new Error('Expected one BlogPosting for an article');
  for (const article of articles) {
    if (article.url !== canonical || article['@id'] !== canonical + '#article')
      throw new Error('BlogPosting must match the canonical URL');
    const date = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
    const publisherRef = z.object({ '@id': z.literal(site.publisher['@id']) });
    z.object({
      headline: nonEmpty,
      description: nonEmpty,
      datePublished: date,
      dateModified: date,
      author: z.union([publisherRef, z.object({ '@type': z.literal('Person'), name: nonEmpty })]),
      publisher: publisherRef,
      image: z.httpUrl(),
      mainEntityOfPage: z.object({ '@id': z.literal(page['@id']) }),
    }).parse(article);
  }
  for (const node of nodes) {
    if (node['@type'] === 'BreadcrumbList') {
      z.object({
        itemListElement: z
          .array(
            z.object({
              '@type': z.literal('ListItem'),
              name: nonEmpty,
              position: z.int().positive(),
              item: z.httpUrl(),
            }),
          )
          .min(1),
      }).parse(node);
    }
  }
};

const validatePage = (html: string, path: string, indexable: boolean) => {
  let restricted = false;
  let isArticle = false;
  let canonical: string | undefined;
  const scripts: string[] = [];
  const nodes = parse(html).childNodes.slice();
  for (const node of nodes) {
    if (!('tagName' in node)) continue;
    nodes.push(...node.childNodes);
    if (!['meta', 'link', 'script'].includes(node.tagName)) continue;
    const attrs = Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
    if (node.tagName === 'meta' && attrs.name?.toLowerCase() === 'robots') {
      if (indexable && /\b(noindex|none)\b/iu.test(attrs.content)) return;
      if (/^noindex,\s*nofollow$/iu.test(attrs.content)) restricted = true;
    }
    if (!indexable && node.tagName === 'link' && /\bsitemap\b/iu.test(attrs.rel))
      throw new Error(`${path}: unexpected sitemap link`);
    if (node.tagName === 'meta' && attrs.property === 'og:type' && attrs.content === 'article') isArticle = true;
    if (node.tagName === 'link' && attrs.rel === 'canonical') canonical = attrs.href;
    if (node.tagName === 'script' && attrs.type?.toLowerCase() === 'application/ld+json') scripts.push(serialize(node));
  }
  if (!indexable) {
    if (!restricted) throw new Error(`${path}: expected noindex, nofollow`);
    if (scripts.length) throw new Error(`${path}: unexpected JSON-LD`);
    return;
  }
  if (scripts.length !== 1) throw new Error(`${path}: exactly one JSON-LD block is required`);
  try {
    validateGraph(JSON.parse(scripts[0]), canonical, isArticle);
  } catch (cause) {
    throw new Error(`${path}: invalid JSON-LD: ${String(cause)}`, { cause });
  }
};

export const validateBuild = async (outputDirectory: string) => {
  const output = resolve(outputDirectory);
  if (!(await stat(output).catch(() => undefined))?.isDirectory()) {
    throw new Error(`Build output directory does not exist: ${output}`);
  }

  const files = await listFiles(output);
  const { cms, indexable } = deployment();
  const required: string[] = [...requiredOutputPaths];
  if (cms) required.push('admin/index.html');
  if (indexable) required.push('sitemap-index.xml');
  const missingPaths = required.filter((path) => !files.includes(path));
  if (missingPaths.length > 0) {
    throw new Error(`Build output is missing required paths:\n${missingPaths.join('\n')}`);
  }

  for (const path of files) {
    if (!cms && (path.startsWith('admin/') || path === 'admin.html')) throw new Error(`${path}: unexpected CMS output`);
    if (!indexable && /(?:^|\/)sitemap[^/]*\.xml(?:\.gz)?$/iu.test(path))
      throw new Error(`${path}: unexpected sitemap`);
    const content = await readFile(join(output, path), 'utf8');
    if (!indexable && path === 'robots.txt' && content.trim() !== 'User-agent: *\nDisallow: /')
      throw new Error('robots.txt: expected a blanket crawl prohibition');
    if (!cms && path.endsWith('.js') && /sveltia|admin\/formatter/iu.test(content))
      throw new Error(`${path}: unexpected CMS script`);

    for (const pattern of forbiddenOutputPatterns) {
      const match = content.match(pattern);
      if (match) throw new Error(`Build output contains forbidden text in ${path}: ${match[0]}`);
    }
    if (path.endsWith('.html') && (!indexable || (path !== '404.html' && !path.startsWith('admin/'))))
      validatePage(content, path, indexable);
  }
};

const isEntryPoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  await validateBuild(join(projectDirectory, 'dist'));
  console.log(`Validated required build outputs and scanned generated text.`);
}

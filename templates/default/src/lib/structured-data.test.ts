import { expect, test } from 'vitest';

import { site } from '../config/site';
import { serializeGraph, structuredData } from './structured-data';

const root = 'https://example.org/project/';
const page = { root, canonical: root, image: root + 'card.svg' };

test('links the default publisher, site and home page under a deployment base', () => {
  const graph = structuredData({ ...site, structuredData: undefined }, page);
  expect(graph).toMatchObject({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': root + '#publisher', name: site.name, url: root, logo: root + 'favicon.svg' },
      { '@type': 'WebSite', '@id': root + '#website', publisher: { '@id': root + '#publisher' } },
      { '@type': 'WebPage', '@id': root + '#webpage', url: root, isPartOf: { '@id': root + '#website' } },
    ],
  });
});

test('uses the person as the profile subject and omits unset contact fields', () => {
  const graph = structuredData(
    {
      ...site,
      structuredData: { kind: 'person' },
      socialLinks: [{ label: 'Profile', href: '/profile/' }],
    },
    { ...page, canonical: root + 'about/', profile: true },
  );
  expect(graph?.['@graph'][0]).toEqual({
    '@type': 'Person',
    '@id': root + '#publisher',
    name: site.name,
    url: root,
    image: page.image,
    sameAs: [root + 'profile/'],
  });
  expect(graph?.['@graph'][2]).toMatchObject({ '@type': 'ProfilePage', mainEntity: { '@id': root + '#publisher' } });
});

test('merges public business details over configuration without requiring a street', () => {
  const graph = structuredData(
    {
      ...site,
      structuredData: {
        kind: 'local-business',
        type: 'ProfessionalService',
        telephone: '123',
        country: 'US',
        areaServed: ['Denver'],
      },
    },
    page,
    { name: 'Studio', telephone: '456', locality: 'Denver' },
  );
  expect(graph?.['@graph'][0]).toMatchObject({
    '@type': 'ProfessionalService',
    name: 'Studio',
    telephone: '456',
    areaServed: ['Denver'],
    address: { '@type': 'PostalAddress', addressLocality: 'Denver', addressCountry: 'US' },
  });
  expect(JSON.stringify(graph)).not.toContain('streetAddress');
});

test('links published posts to their page, author and nested breadcrumb trail', () => {
  const canonical = root + 'articles/new/';
  const publishedTime = '2026-01-01';
  const graph = structuredData(
    {
      ...site,
      name: 'Site',
      author: 'Editor',
      structuredData: undefined,
      navigation: [
        { label: 'Home', href: '/' },
        { label: 'Articles', href: '/articles/' },
      ],
    },
    {
      ...page,
      canonical,
      title: 'New',
      type: 'article',
      publishedTime,
      description: 'News',
    },
  );
  expect(graph?.['@graph']).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        '@type': 'WebPage',
        mainEntity: { '@id': canonical + '#article' },
        breadcrumb: { '@id': canonical + '#breadcrumb' },
      }),
      expect.objectContaining({
        '@type': 'BlogPosting',
        headline: 'New',
        description: 'News',
        image: page.image,
        datePublished: publishedTime,
        dateModified: publishedTime,
        author: { '@type': 'Person', name: 'Editor' },
        mainEntityOfPage: { '@id': canonical + '#webpage' },
      }),
      expect.objectContaining({
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: root },
          { '@type': 'ListItem', position: 2, name: 'Articles', item: root + 'articles/' },
          { '@type': 'ListItem', position: 3, name: 'New', item: canonical },
        ],
      }),
    ]),
  );
});

test('never emits structured data for drafts or private pages', () => {
  expect(structuredData(site, { ...page, type: 'article', draft: true })).toBeUndefined();
  expect(structuredData(site, { ...page, noindex: true })).toBeUndefined();
});

test('serializes page extensions and untrusted content without closing the script', () => {
  const name = '</script><script>alert(1)</script>';
  const graph = structuredData(site, { ...page, structuredDataNodes: [{ '@type': 'Service', name }] });
  const json = serializeGraph(graph!);
  expect(json).not.toContain('<');
  expect(JSON.parse(json)['@graph']).toContainEqual({ '@type': 'Service', name });
});

test('uses the publisher for unsigned posts and derives labels for routes outside navigation', () => {
  const graph = structuredData(
    { ...site, author: '', navigation: [], structuredData: { kind: 'local-business', openingHours: 'Mo 09:00-18:00' } },
    {
      ...page,
      canonical: root + 'news/start/',
      type: 'article',
      publishedTime: '2026-01-01',
      modifiedTime: '2026-01-02',
    },
  );
  expect(graph?.['@graph'][0]).toMatchObject({ '@type': 'LocalBusiness', openingHours: 'Mo 09:00-18:00' });
  expect(graph?.['@graph'][3]).toMatchObject({ author: { '@id': root + '#publisher' }, dateModified: '2026-01-02' });
  expect(graph?.['@graph'][4]).toMatchObject({
    itemListElement: [{ name: site.name }, { name: 'news' }, { name: site.name }],
  });
});

import type { Graph, LocalBusiness, LocalBusinessLeaf, Thing } from 'schema-dts';

import type { PublisherDetails, SiteConfig } from '../config/site';

export interface PageMetadata {
  structuredDataNodes?: readonly Thing[];
  profile?: boolean;
  draft?: boolean;
  noindex?: boolean;
  type?: 'article' | 'website';
  title?: string;
  description?: string;
  publishedTime?: string;
  modifiedTime?: string;
}

interface Page extends PageMetadata {
  root: string;
  canonical: string;
  image: string;
}

export function structuredData(site: SiteConfig, page: Page, details: PublisherDetails = {}): Graph | undefined {
  if (page.draft || page.noindex) return undefined;
  const { root, canonical } = page;
  const publisher = { '@id': root + '#publisher' };
  const website = { '@id': root + '#website' };
  const sameAs = site.socialLinks.map(({ href }) => new URL(href.replace(/^\/(?!\/)/u, ''), root).href);
  const { name, telephone, email, locality, region, country, streetAddress, openingHours, areaServed } = {
    ...site.structuredData,
    ...details,
  };
  const identity = {
    ...publisher,
    name: name || site.name,
    url: root,
    sameAs: sameAs.length ? sameAs : undefined,
    telephone,
    email,
    address:
      locality || region || country || streetAddress
        ? {
            '@type': 'PostalAddress' as const,
            addressLocality: locality,
            addressRegion: region,
            addressCountry: country,
            streetAddress,
          }
        : undefined,
  };
  const organization = {
    ...identity,
    logo: root + 'favicon.svg',
    areaServed: areaServed?.length ? areaServed : undefined,
  };
  const business = { ...organization, '@type': 'LocalBusiness', openingHours } satisfies LocalBusinessLeaf;
  const webpage = { '@id': canonical + '#webpage' };
  const article = page.type === 'article' ? { '@id': canonical + '#article' } : undefined;
  const title = page.title ?? site.name;
  const segments = canonical.slice(root.length).split('/').filter(Boolean);
  const breadcrumb = segments.length > 1 ? { '@id': canonical + '#breadcrumb' } : undefined;
  const publisherNode =
    site.structuredData?.kind === 'person'
      ? ({ ...identity, '@type': 'Person', image: page.image } as const)
      : site.structuredData?.kind === 'local-business'
        ? // TypeScript cannot distribute the configured subtype over the LocalBusiness union.
          ({ ...business, '@type': site.structuredData.type ?? business['@type'] } as Exclude<LocalBusiness, string>)
        : ({ ...organization, '@type': 'Organization' } as const);
  const nodes: Thing[] = [
    publisherNode,
    {
      ...website,
      '@type': 'WebSite',
      name: site.name,
      url: root,
      publisher: { ...publisher, '@type': publisherNode['@type'] },
    },
    {
      ...webpage,
      '@type': page.profile ? 'ProfilePage' : 'WebPage',
      mainEntity: page.profile ? publisher : article,
      url: canonical,
      name: title,
      description: page.description ?? site.description,
      image: page.image,
      isPartOf: website,
      breadcrumb,
    },
  ];
  if (article) {
    nodes.push({
      ...article,
      '@type': 'BlogPosting',
      url: canonical,
      mainEntityOfPage: webpage,
      headline: title,
      description: page.description ?? site.description,
      image: page.image,
      datePublished: page.publishedTime,
      dateModified: page.modifiedTime ?? page.publishedTime,
      publisher,
      author: site.author && site.author !== identity.name ? { '@type': 'Person', name: site.author } : publisher,
    });
  }
  if (breadcrumb) {
    nodes.push({
      ...breadcrumb,
      '@type': 'BreadcrumbList',
      itemListElement: ['', ...segments].map((segment, index) => {
        const path = index ? '/' + segments.slice(0, index).join('/') + '/' : '/';
        const label = site.navigation.find((link) => link.href === path)?.label;
        const last = index === segments.length;
        return {
          '@type': 'ListItem' as const,
          position: index + 1,
          name: last ? title : (label ?? (segment || site.name)),
          item: last ? canonical : root + path.slice(1),
        };
      }),
    });
  }
  return { '@context': 'https://schema.org', '@graph': [...nodes, ...(page.structuredDataNodes ?? [])] };
}

export function serializeGraph(graph: Graph): string {
  return JSON.stringify(graph).replaceAll('<', '\\u003c');
}

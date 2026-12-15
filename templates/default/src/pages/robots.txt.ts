import type { APIRoute } from 'astro';

import { deployment } from '../../scripts/deployment';
import { resolveSiteHref } from '../lib/paths';

export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error('Robots metadata requires Astro site configuration.');
  const rules = deployment().indexable
    ? `User-agent: *\nAllow: /\nSitemap: ${new URL(resolveSiteHref('/sitemap-index.xml'), site)}\n`
    : 'User-agent: *\nDisallow: /\n';
  return new Response(rules, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};

import { readFileSync } from 'node:fs';

import { normalizePublicSite } from '../src/lib/public-site.ts';

function readUrls(): Record<string, string> {
  try {
    const urls = JSON.parse(readFileSync(new URL('../site-urls.json', import.meta.url), 'utf8'));
    if (
      urls &&
      typeof urls === 'object' &&
      !Array.isArray(urls) &&
      Object.values(urls).every((value) => typeof value === 'string')
    )
      return urls;
  } catch {
    // Parser errors may include private input.
  }
  throw new Error('Expected a map of deployment names to URLs in site-urls.json.');
}

function resolveSite(mode: 'local' | 'configured' | 'deploy') {
  const urls = readUrls();
  const { FORGE_DEPLOYMENT, PUBLIC_SITE_URL, FORGE_PAGES_URL, FORGE_PATH_PREFIX } = process.env;
  const name =
    FORGE_DEPLOYMENT ??
    (mode === 'local' ? (Object.hasOwn(urls, 'production') ? 'production' : Object.keys(urls)[0]) : undefined);
  if (!name || !Object.hasOwn(urls, name))
    throw new Error('Unknown deployment. Check FORGE_DEPLOYMENT and site-urls.json.');
  const configured = urls[name];
  const discovery = configured === '' && Object.keys(urls).length === 1;
  const value =
    PUBLIC_SITE_URL ?? (discovery ? (mode === 'local' ? 'https://example.com' : FORGE_PAGES_URL) : configured);
  if (value === undefined && mode === 'configured') return;
  if (!value) throw new Error('Set an explicit HTTPS URL in site-urls.json before deploying.');
  const site = normalizePublicSite(value, mode === 'local' && PUBLIC_SITE_URL !== undefined);
  if (FORGE_PATH_PREFIX && site.pathname.split('/').at(-2) !== FORGE_PATH_PREFIX)
    throw new Error('Public URL must end with the GitLab Pages path prefix.');
  return site;
}

export function publicSiteUrl() {
  return resolveSite('local')!;
}

if (import.meta.main) {
  const site = resolveSite(process.argv[2] === '--configured' ? 'configured' : 'deploy');
  console.log(site?.href ?? '');
}

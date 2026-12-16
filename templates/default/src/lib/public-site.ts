export function normalizePublicSite(value: string, allowLocal = false): URL {
  let publicSite: URL;
  try {
    publicSite = new URL(value);
  } catch {
    throw new Error('The public site URL must be an absolute URL.');
  }
  if (
    (publicSite.protocol !== 'https:' &&
      !(allowLocal && publicSite.protocol === 'http:' && publicSite.hostname === 'localhost')) ||
    !/^https?:\/\/[^/]/i.test(value) ||
    /[\s\\$]|%(?![\da-f]{2})/i.test(value) ||
    [...value].some((character) => character <= ' ' || character === '\u007f') ||
    publicSite.username ||
    publicSite.password ||
    publicSite.href.includes('?') ||
    publicSite.href.includes('#')
  ) {
    throw new Error('The public site URL must use HTTPS without credentials, a query, or a fragment.');
  }

  publicSite.pathname = `${publicSite.pathname.replace(/\/+$/, '')}/`;
  return publicSite;
}

import type { APIRequest, Request } from '@playwright/test';

export async function createSmokeClient(request: APIRequest, deploymentUrl: string, env = process.env) {
  const trusted = env.FORGE_SMOKE_TRUSTED_ORIGIN ?? '';
  if (!/^https:\/\/[^/\\\s@?#]+\/?$/iu.test(trusted) || !URL.canParse(trusted)) {
    throw new Error('Untrusted smoke origin');
  }
  const origin = new URL(trusted).origin;
  if (new URL(deploymentUrl).origin !== origin) throw new Error('Untrusted smoke origin');
  const names = env.FORGE_SMOKE_HEADERS!.split(',');
  const extraHTTPHeaders = Object.fromEntries(
    names.map((name, index) => {
      const value = env[`FORGE_SMOKE_SECRET_${index}`];
      if (!value?.trim() || /[\r\n]/u.test(value)) throw new Error('Missing or invalid smoke credential');
      return [name, value];
    }),
  );
  const client = await request.newContext({ extraHTTPHeaders });
  return {
    async fetch(resource: string | Request) {
      const url = typeof resource === 'string' ? resource : resource.url();
      if (new URL(url).origin !== origin) throw new Error('Unexpected smoke origin');
      try {
        // Playwright forwards custom headers across redirects and includes them in network errors.
        return await client.fetch(resource, { maxRedirects: 0 });
      } catch {
        throw new Error('Protected smoke request failed');
      }
    },
    dispose: () => client.dispose(),
  };
}

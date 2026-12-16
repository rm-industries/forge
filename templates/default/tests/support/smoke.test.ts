import { once } from 'node:events';
import { createServer } from 'node:http';

import { request } from '@playwright/test';
import { expect, test, vi } from 'vitest';

import ProtectedSmokeReporter from '../smoke/reporter';
import { createSmokeClient } from './smoke';

test.each([
  'http://site.example',
  'https:site.example',
  'https://site.example/a/..',
  'https://user@site.example',
  'bad',
])('rejects invalid trust %s', async (origin) => {
  await expect(
    createSmokeClient(request, origin.startsWith('http:') ? origin : 'https://site.example', {
      FORGE_SMOKE_TRUSTED_ORIGIN: origin,
      FORGE_SMOKE_HEADERS: 'Authorization',
      FORGE_SMOKE_SECRET_0: 'private-marker',
    }),
  ).rejects.toThrow('Untrusted smoke origin');
});

test('sends gate credentials only to the deployment and hides request errors', async () => {
  const seen: unknown[] = [];
  const server = createServer((req, res) => {
    seen.push(req.headers['cf-access-client-secret']);
    if (req.url === '/redirect') res.writeHead(302, { Location: override });
    if (req.url === '/fail') req.socket.destroy();
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
  const url = `https://127.0.0.1:${address.port}`;
  const credentials = {
    FORGE_SMOKE_HEADERS: 'CF-Access-Client-Secret',
    FORGE_SMOKE_SECRET_0: 'private-marker',
  };
  const other = createServer((req, res) => {
    seen.push(req.headers['cf-access-client-secret']);
    res.end();
  });
  other.listen(0, '127.0.0.1');
  await once(other, 'listening');
  const alternate = other.address();
  if (!alternate || typeof alternate === 'string') throw new Error('Expected a TCP address');
  const override = `https://127.0.0.1:${alternate.port}`;
  const env = { ...credentials, FORGE_SMOKE_TRUSTED_ORIGIN: url };
  try {
    await expect(createSmokeClient(request, url, credentials)).rejects.toThrow('Untrusted smoke origin');
    await expect(createSmokeClient(request, override, env)).rejects.toThrow('Untrusted smoke origin');
    // Use plain loopback transport after origin checks so the fixture needs no certificate.
    const localRequest: typeof request = {
      async newContext(options) {
        const context = await request.newContext(options);
        const fetch = context.fetch.bind(context);
        context.fetch = (resource, settings) => fetch(String(resource).replace('https:', 'http:'), settings);
        return context;
      },
    };
    const client = await createSmokeClient(localRequest, url + '/nested/', env);
    try {
      expect((await client.fetch(url)).ok()).toBe(true);
      expect((await client.fetch(url + '/redirect')).status()).toBe(302);
      await expect(client.fetch(override + '/asset.js')).rejects.toThrow('Unexpected smoke origin');
      await expect(client.fetch(url + '/fail')).rejects.toThrow(/^Protected smoke request failed$/u);
      expect(seen).toEqual(['private-marker', 'private-marker', 'private-marker']);
    } finally {
      await client.dispose();
    }
  } finally {
    other.close();
    server.close();
  }
});

test('prints only the protected smoke status, even when the failure contains a secret', () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const result = { status: 'failed' as const, startTime: new Date(), duration: 1, error: 'private-marker' };
    new ProtectedSmokeReporter().onEnd(result);
    expect(log.mock.calls).toEqual([['Protected deployment smoke check: failed']]);
  } finally {
    log.mockRestore();
  }
});

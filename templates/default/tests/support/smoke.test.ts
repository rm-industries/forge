import { once } from 'node:events';
import { createServer } from 'node:http';

import { request } from '@playwright/test';
import { expect, test, vi } from 'vitest';

import ProtectedSmokeReporter from '../smoke/reporter';
import { createSmokeClient } from './smoke';

test('sends gate credentials only to the deployment and hides request errors', async () => {
  const seen: unknown[] = [];
  const server = createServer((req, res) => {
    seen.push(req.headers['cf-access-client-secret']);
    if (req.url === '/redirect') res.writeHead(302, { Location: '/other' });
    if (req.url === '/fail') req.socket.destroy();
    res.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
  const url = `http://127.0.0.1:${address.port}`;
  const client = await createSmokeClient(request, url, {
    FORGE_SMOKE_HEADERS: 'CF-Access-Client-Secret',
    FORGE_SMOKE_SECRET_0: 'private-marker',
  });
  try {
    expect((await client.fetch(url)).ok()).toBe(true);
    expect((await client.fetch(url + '/redirect')).status()).toBe(302);
    await expect(client.fetch('https://other.example/')).rejects.toThrow('Unexpected smoke origin');
    await expect(client.fetch(url + '/fail')).rejects.toThrow(/^Protected smoke request failed$/u);
    expect(seen).toEqual(['private-marker', 'private-marker', 'private-marker']);
  } finally {
    await client.dispose();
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

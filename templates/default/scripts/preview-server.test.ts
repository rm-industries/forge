import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const command = fileURLToPath(new URL('preview-server.ts', import.meta.url));

const listen = async (server: Server, port = 0) => {
  await new Promise<void>((ready) => server.listen(port, '127.0.0.1', ready));
  return (server.address() as AddressInfo).port;
};
const close = (server: Server) => new Promise<void>((done) => server.close(() => done()));
const freePort = async () => {
  const probe = createServer();
  const port = await listen(probe);
  await close(probe);
  return port;
};

// Run the preview command the way Playwright and Lighthouse do, from the site root.
const startPreview = (root: string, port: string) => {
  const child = spawn(process.execPath, [command], {
    cwd: root,
    env: { ...process.env, PLAYWRIGHT_PORT: port },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exited = once(child, 'exit').then(([code]) => ({ code: code as number | null, output }));
  const ready = () =>
    new Promise<void>((resolve, reject) => {
      child.stdout.on('data', () => output.includes('Preview ready') && resolve());
      void exited.then(({ code }) => reject(new Error(`Preview exited with ${code}: ${output}`)));
    });
  return { child, ready, exited };
};

describe('preview server command', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'preview-server-'));
    mkdirSync(join(root, 'dist'));
    writeFileSync(join(root, 'dist/index.html'), '<!doctype html><title>Mounted site</title>');
    writeFileSync(
      join(root, 'astro.config.mjs'),
      "export default { site: 'https://public.example', base: '/mounted/' };",
    );
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('serves the configured mount on PLAYWRIGHT_PORT and releases the port when stopped', async () => {
    const port = await freePort();
    const preview = startPreview(root, String(port));
    try {
      await preview.ready();
      const response = await fetch(`http://127.0.0.1:${port}/mounted/`);
      expect(await response.text()).toContain('Mounted site');
    } finally {
      preview.child.kill('SIGTERM');
      await preview.exited;
    }
    const reuse = createServer();
    expect(await listen(reuse, port)).toBe(port);
    await close(reuse);
  }, 30_000);

  it('fails on an occupied port without switching ports or disturbing the existing server', async () => {
    const existing = createServer((_request, response) => response.end('existing server'));
    const port = await listen(existing);
    try {
      const { code, output } = await startPreview(root, String(port)).exited;
      expect(code).toBe(1);
      expect(output).toContain(`Cannot start the preview server on http://127.0.0.1:${port}`);
      expect(output).not.toContain('Preview ready');
      expect(await (await fetch(`http://127.0.0.1:${port}/mounted/`)).text()).toBe('existing server');
    } finally {
      await close(existing);
    }
  }, 30_000);

  it('rejects an invalid PLAYWRIGHT_PORT before starting a server', async () => {
    const { code, output } = await startPreview(root, '65536').exited;
    expect(code).toBe(1);
    expect(output).toContain('PLAYWRIGHT_PORT must be an integer between 1 and 65535.');
  }, 30_000);
});

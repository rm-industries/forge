import { connect } from 'node:net';
import { pathToFileURL } from 'node:url';

import { preview } from 'astro';

import { parsePreviewPort } from '../tests/support/preview-url.ts';

const host = '127.0.0.1';

// A server on ::1 or a wildcard address does not stop a 127.0.0.1 bind, yet it still
// answers (or is shadowed on) the port, so check both loopback addresses first.
const loopbackAddresses = ['127.0.0.1', '::1'];

const acceptsConnections = (address: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect({ host: address, port });
    socket.setTimeout(1_000, () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

// Browser checks own this foreground server. A strict port never falls through to
// another one, and the programmatic API leaves developer preview lock files alone.
const startPreviewServer = async (port: number, root = process.cwd()) => {
  const unavailable = (cause?: unknown) =>
    new Error(
      `Cannot start the preview server on http://${host}:${port}. Stop the process using that port or choose a free one with PLAYWRIGHT_PORT.`,
      { cause },
    );
  const inUse = await Promise.all(loopbackAddresses.map((address) => acceptsConnections(address, port)));
  if (inUse.includes(true)) throw unavailable();
  try {
    return await preview({ root, server: { host, port }, vite: { preview: { strictPort: true } } });
  } catch (cause) {
    throw unavailable(cause);
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const server = await startPreviewServer(parsePreviewPort(process.env.PLAYWRIGHT_PORT));
    console.log(`Preview ready on http://${host}:${server.port}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

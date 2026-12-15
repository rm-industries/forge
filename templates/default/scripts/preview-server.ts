import { pathToFileURL } from 'node:url';

import { preview } from 'astro';

import { parsePreviewPort } from '../tests/support/preview-url.ts';

const host = '127.0.0.1';

// Browser checks own this foreground server. A strict port never falls through to
// another one, and the programmatic API leaves developer preview lock files alone.
const startPreviewServer = async (port: number, root = process.cwd()) => {
  try {
    return await preview({ root, server: { host, port }, vite: { preview: { strictPort: true } } });
  } catch (cause) {
    throw new Error(
      `Cannot start the preview server on http://${host}:${port}. Stop the process using that port or choose a free one with PLAYWRIGHT_PORT.`,
      { cause },
    );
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

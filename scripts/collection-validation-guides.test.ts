import { readFileSync } from 'node:fs';

import { expect, test } from 'vitest';

// The guides publish the example that `npm run test:template:collections` builds, so they
// must show the fixture's code exactly.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const fixture = (path: string) => read(`fixtures/collection-validation/${path}`).trim();
const guides = ['docs/content-and-cms.md', 'templates/default/docs/guides/content-and-cms.md'];
const page = fixture('src/pages/services.astro');
const examples = [
  ['ts', fixture('src/content.config.ts')],
  ['ts', fixture('src/lib/collection-rules.ts')],
  ['astro', page.slice(0, page.indexOf('\n---', 3) + 4)],
] as const;

test.each(guides)('%s shows the verified collection validation example', (guide) => {
  const source = read(guide);
  for (const [language, code] of examples) expect(source).toContain(`\`\`\`${language}\n${code}\n\`\`\``);
});

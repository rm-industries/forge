import { readFileSync } from 'node:fs';

import { expect, test } from 'vitest';

// The repository and generated starter guides publish the same collection sections, and their
// code must match the tests and fixture that run in CI.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const guides = ['docs/content-and-cms.md', 'templates/default/docs/guides/content-and-cms.md'];

const testingHeading = '## Test collection code with Vitest';

const testingSection = (markdown: string) => {
  const start = markdown.indexOf(`${testingHeading}\n`);
  const end = markdown.indexOf('\n## ', start + testingHeading.length);
  return start < 0 ? '' : markdown.slice(start, end < 0 ? undefined : end);
};

const typeScriptLines = (markdown: string) =>
  [...markdown.matchAll(/^```ts\n([\s\S]*?)^```$/gmu)].flatMap(([, code = '']) =>
    code
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  );

test.each(guides)('%s shows code from the running article tests', (guide) => {
  const tests = new Set(
    read('templates/default/src/lib/articles.test.ts')
      .split('\n')
      .map((line) => line.trim()),
  );
  const lines = typeScriptLines(testingSection(read(guide)));

  expect(lines.length).toBeGreaterThan(10);
  expect(lines.filter((line) => !tests.has(line))).toEqual([]);
});

test('repository and generated guides publish the same collection testing section', () => {
  const [repository, generated] = guides.map((guide) => testingSection(read(guide)));

  expect(repository).not.toBe('');
  expect(repository?.replaceAll('](../templates/default/src/', '](../../src/')).toBe(generated);
});

// The guides publish the example that `npm run test:template:collections` builds, so they
// must show the fixture's code exactly.
const fixture = (path: string) => read(`fixtures/collection-validation/${path}`).trim();
const page = fixture('src/pages/services.astro');
const validationExamples = [
  ['ts', fixture('src/content.config.ts')],
  ['ts', fixture('src/lib/collection-rules.ts')],
  ['astro', page.slice(0, page.indexOf('\n---', 3) + 4)],
] as const;

test.each(guides)('%s shows the verified collection validation example', (guide) => {
  const source = read(guide);
  for (const [language, code] of validationExamples) expect(source).toContain(`\`\`\`${language}\n${code}\n\`\`\``);
});

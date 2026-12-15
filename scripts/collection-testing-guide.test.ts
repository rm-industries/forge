import { readFile } from 'node:fs/promises';

import { expect, test } from 'vitest';

const root = new URL('../', import.meta.url);
const read = async (path: string) => readFile(new URL(path, root), 'utf8');
const heading = '## Test collection code with Vitest';
const guides = ['docs/content-and-cms.md', 'templates/default/docs/guides/content-and-cms.md'];

const section = (markdown: string) => {
  const start = markdown.indexOf(`${heading}\n`);
  const end = markdown.indexOf('\n## ', start + heading.length);
  return start < 0 ? '' : markdown.slice(start, end < 0 ? undefined : end);
};

const typeScriptLines = (markdown: string) =>
  [...markdown.matchAll(/^```ts\n([\s\S]*?)^```$/gmu)].flatMap(([, code = '']) =>
    code
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  );

test.each(guides)('%s shows code from the running article tests', async (guide) => {
  const tests = new Set(
    (await read('templates/default/src/lib/articles.test.ts')).split('\n').map((line) => line.trim()),
  );
  const lines = typeScriptLines(section(await read(guide)));

  expect(lines.length).toBeGreaterThan(10);
  expect(lines.filter((line) => !tests.has(line))).toEqual([]);
});

test('repository and generated guides publish the same collection testing section', async () => {
  const [repository, generated] = await Promise.all(guides.map(async (guide) => section(await read(guide))));

  expect(repository).not.toBe('');
  expect(repository.replaceAll('](../templates/default/src/', '](../../src/')).toBe(generated);
});

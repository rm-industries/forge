import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { resolvePreviewPath } from './support/site';

test('local CMS saves Markdown and JSON entries', async ({ page }) => {
  const entries = [
    {
      path: 'src/content/business.md',
      collection: 'Pages',
      entry: 'Business details',
      field: 'Summary',
      body: '# Saved content\n\nSaved body.',
      saved: 'Saved business summary',
    },
    {
      path: 'src/content/hours.json',
      collection: 'Pages',
      entry: 'Opening hours',
      field: 'Summary',
      saved: 'Saved opening hours',
    },
    {
      path: 'src/content/articles/cms-article.md',
      collection: 'Articles',
      entry: 'CMS article',
      field: 'Description',
      body: 'Saved body.',
      saved: 'Saved article description',
    },
  ];
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      value: () => navigator.storage.getDirectory(),
    });
  });
  await page.route('https://*.github.com/**', (route) => route.abort());
  await page.goto(resolvePreviewPath('/admin/'));
  for (const { path } of entries) {
    const source = await readFile(path, 'utf8');
    await page.evaluate(
      async ({ path, source }) => {
        const root = await navigator.storage.getDirectory();
        await root.getDirectoryHandle('.git', { create: true });
        const parts = path.split('/');
        const name = parts.pop()!;
        let folder = root;
        for (const part of parts) folder = await folder.getDirectoryHandle(part, { create: true });
        const writer = await (await folder.getFileHandle(name, { create: true })).createWritable();
        await writer.write(source);
        await writer.close();
      },
      { path, source },
    );
  }

  await page.getByRole('button', { name: 'Work with Local Repository' }).click();
  const editor = page.getByRole('group', { name: 'Content Editor' });
  // Export files only after all entries pass, so a Playwright retry starts with the original seeds.
  const outputs = new Map<string, string>();
  let activeCollection: string | undefined;
  for (const { path, collection, entry, field, body, saved } of entries) {
    if (collection !== activeCollection) {
      await page.getByRole('treeitem', { name: new RegExp(`^${collection}\\b`) }).click();
      activeCollection = collection;
    }
    await page.getByRole('row', { name: new RegExp(entry) }).click();
    await editor.getByRole('textbox', { name: field, exact: true }).fill(saved);
    if (body !== undefined) {
      await editor.getByRole('button', { name: 'Edit in Markdown', exact: true }).click();
      await editor
        .getByRole('textbox', { name: 'Body', exact: true })
        .fill(`${body}\n\n\`\`\`js\nconst value={hello:"world"};\n\`\`\`\n`);
    }
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor).not.toBeVisible();

    const source = await page.evaluate(async (path) => {
      const parts = path.split('/');
      const name = parts.pop()!;
      let folder = await navigator.storage.getDirectory();
      for (const part of parts) folder = await folder.getDirectoryHandle(part);
      return (await (await folder.getFileHandle(name)).getFile()).text();
    }, path);
    if (body === undefined) {
      expect(JSON.parse(source)).toEqual({ summary: saved });
    } else {
      expect(source).toContain(`${field.toLowerCase()}: ${saved}`);
      expect(source).toContain("const value = { hello: 'world' };");
      expect(source).toBe(
        execFileSync('node_modules/.bin/oxfmt', ['--stdin-filepath', path], {
          input: source,
          encoding: 'utf8',
        }),
      );
    }
    outputs.set(path, source);
  }

  for (const [path, source] of outputs) await writeFile(path, source);
});

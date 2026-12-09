import { strictEqual } from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { satisfies } from 'semver';
import { expect, test } from 'vitest';

const astroManifest = new URL(import.meta.resolve('astro/package.json'));
const astro = fileURLToPath(new URL('./bin/astro.mjs', astroManifest));
const { engines } = JSON.parse(readFileSync(astroManifest, 'utf8')) as { engines: { node: string } };
const supported = satisfies(process.versions.node, engines.node);
const tsc = fileURLToPath(new URL('./bin/tsc', import.meta.resolve('typescript/package.json')));

test.skipIf(!supported)(
  'builds with named Markdown and JSON entries and rejects broken files on subsequent builds',
  async () => {
    const root = await mkdtemp(join(process.cwd(), '.file-collection-'));
    const run = (...args: string[]) => {
      const result = spawnSync(process.execPath, args, {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', FORCE_COLOR: '0' },
      });
      if (result.error) throw result.error;
      return { status: result.status, output: result.stdout + result.stderr };
    };
    const build = () => run(astro, 'build');

    try {
      await mkdir(join(root, 'src/pages'), { recursive: true });
      await writeFile(
        join(root, 'src/content.config.ts'),
        `import { createAstroCollections } from '../../src/astro/index.ts';
import { defineModels } from '../../src/index.ts';
const fields = { title: { kind: 'string', label: 'Title', required: true } } as const;
export const collections = createAstroCollections(defineModels([
  {
    name: 'copy',
    label: 'Page copy',
    storage: 'file',
    files: [
      {
        name: 'home',
        path: 'src/copy.md',
        body: { name: 'body', label: 'Body', required: true },
        fields,
      },
      {
        name: 'contact',
        path: 'src/contact.json',
        fields: { phone: { kind: 'number', label: 'Phone', required: true } },
      },
      {
        name: 'optional',
        path: 'src/optional.md',
        fields: { title: { kind: 'string', label: 'Title' } },
      },
    ],
  },
  {
    name: 'settings',
    label: 'Settings',
    storage: 'file',
    file: { name: 'business', path: 'src/settings.json' },
    fields,
  },
  {
    name: 'articles',
    label: 'Articles',
    labelSingular: 'Article',
    folder: 'src/articles',
    slug: '{{slug}}',
    fields,
  },
]));`,
      );
      await writeFile(
        join(root, 'src/pages/index.astro'),
        `---
import { getEntry, render } from 'astro:content';
const home = await getEntry('copy', 'home');
const contact = await getEntry('copy', 'contact');
const business = await getEntry('settings', 'business');
const article = await getEntry('articles', 'first');
if (!home || !contact || !business || !article) throw new Error('Expected fixture entries');
const { Content } = await render(home);
---
<h1>{home.data.title.toUpperCase()}</h1>
<p>{contact.id}: {contact.data.phone + 1}</p>
<p>{business.data.title}</p>
<p>{article.data.title}</p>
<Content />`,
      );
      await writeFile(join(root, 'src/copy.md'), '---\ntitle: Home\n---\n\nWelcome **home**.\n');
      await mkdir(join(root, 'src/articles'));
      await writeFile(join(root, 'src/articles/first.md'), '---\ntitle: First article\n---\n');
      const settings = join(root, 'src/settings.json');
      const valid = '{"title":"Business"}';
      await writeFile(settings, valid);

      await writeFile(join(root, 'src/contact.json'), '{"phone":123}');

      const optional = join(root, 'src/optional.md');
      await writeFile(optional, 'No frontmatter.\n');
      const initial = build();
      strictEqual(initial.status, 0, initial.output);
      const html = await readFile(join(root, 'dist/index.html'), 'utf8');
      expect(html).toContain('<h1>HOME</h1>');
      expect(html).toContain('<p>contact: 124</p>');
      expect(html).toContain('<p>Business</p>');
      expect(html).toContain('<p>First article</p>');
      expect(html).toContain('Welcome <strong>home</strong>.');

      await writeFile(
        join(root, 'src/types.ts'),
        `import { getEntry } from 'astro:content';
import { expectTypeOf } from 'vitest';

const home = await getEntry('copy', 'home');
const contact = await getEntry('copy', 'contact');
const contactByReference = await getEntry({ collection: 'copy', id: 'contact' });
const article = await getEntry('articles', 'first');
expectTypeOf(home).toEqualTypeOf<NonNullable<typeof home> | undefined>();
expectTypeOf(contact).toEqualTypeOf<NonNullable<typeof contact> | undefined>();
expectTypeOf(contactByReference).toEqualTypeOf<NonNullable<typeof contactByReference> | undefined>();
if (!home || !contact || !contactByReference) throw new Error('Expected fixture entries');
expectTypeOf(home.id).toEqualTypeOf<'home'>();
expectTypeOf(home.data.title).toEqualTypeOf<string>();
expectTypeOf(contact.data.phone).toEqualTypeOf<number>();
expectTypeOf(contactByReference.data.phone).toEqualTypeOf<number>();
// @ts-expect-error Contact has no title field.
contact.data.title;
if (article) expectTypeOf(article.data.title).toEqualTypeOf<string>();`,
      );
      const types = run(
        tsc,
        '--ignoreConfig',
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--allowImportingTsExtensions',
        '.astro/types.d.ts',
        'src/types.ts',
      );
      strictEqual(types.status, 0, types.output);

      const config = join(root, 'src/content.config.ts');
      await rename(join(root, 'src/contact.json'), join(root, 'src/contact-moved.json'));
      await writeFile(config, (await readFile(config, 'utf8')).replace('src/contact.json', 'src/contact-moved.json'));
      const moved = build();
      strictEqual(moved.status, 0, moved.output);
      expect(await readFile(join(root, 'dist/index.html'), 'utf8')).toContain('<p>contact: 124</p>');

      const contact = join(root, 'src/contact-moved.json');
      await writeFile(contact, '{"title":"Wrong schema"}');
      const invalidContact = build();
      strictEqual(invalidContact.status, 1, invalidContact.output);
      expect(invalidContact.output).toContain('collection "copy", entry "contact" (src/contact-moved.json)');
      await writeFile(contact, '{"phone":123}');

      for (const frontmatter of ['scalar', 'null', '- item', 'title: [']) {
        await writeFile(optional, `---\n${frontmatter}\n---\n`);
        const failed = build();
        strictEqual(failed.status, 1, failed.output);
        expect(failed.output).toContain('collection "copy", entry "optional" (src/optional.md)');
      }

      await writeFile(optional, '---\n---\n\nEmpty frontmatter.\n');
      const empty = build();
      strictEqual(empty.status, 0, empty.output);

      for (const broken of ['{"title":', '{"title":42}', null]) {
        if (broken === null) await rm(settings);
        else await writeFile(settings, broken);

        const failed = build();
        strictEqual(failed.status, 1, failed.output);
        expect(failed.output).toContain('collection "settings", entry "business" (src/settings.json)');

        await writeFile(settings, valid);
        const restored = build();
        strictEqual(restored.status, 0, restored.output);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  90_000,
);

import { strictEqual } from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
    file: { name: 'home', path: 'src/copy.md' },
    body: { name: 'body', label: 'Body', required: true },
    fields,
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
const business = await getEntry('settings', 'business');
const article = await getEntry('articles', 'first');
const { Content } = await render(home);
---
<h1>{home.data.title.toUpperCase()}</h1>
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

      const initial = build();
      strictEqual(initial.status, 0, initial.output);
      const html = await readFile(join(root, 'dist/index.html'), 'utf8');
      expect(html).toContain('<h1>HOME</h1>');
      expect(html).toContain('<p>Business</p>');
      expect(html).toContain('<p>First article</p>');
      expect(html).toContain('Welcome <strong>home</strong>.');

      await writeFile(
        join(root, 'src/types.ts'),
        `import { getEntry } from 'astro:content';
import { expectTypeOf } from 'vitest';

const home = await getEntry('copy', 'home');
const article = await getEntry('articles', 'first');
if (home && article) {
  expectTypeOf(home.data.title).toEqualTypeOf<string>();
  expectTypeOf(article.data.title).toEqualTypeOf<string>();
}`,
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

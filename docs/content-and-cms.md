# Content and CMS editing

Generated Forge sites store article content as Markdown in `src/content/articles/`. Astro and
Sveltia use the same model from
`src/config/content-models/articles.ts`, so field rules are not duplicated.

## Publish an article in Markdown

Create `src/content/articles/my-first-article.md`:

```md
---
title: My first article
description: What I learned while building this site.
publishedAt: 2026-09-02
tags:
  - notes
draft: false
---

Write the article body here.
```

The file name becomes the article slug. Use a unique lowercase, hyphenated file
name. Required fields, dates, defaults, and body content are validated during
development, type checking, and builds. Do not repeat the title as a top-level
Markdown heading: the front matter `title` is the article's document title, and
the article layout renders it as the page heading.

Set `draft: true` while writing. Draft articles appear during local development
but are omitted from production article pages and RSS output. Before publishing:

```sh
npm run typecheck
npm test
npm run build
npm run validate:build
```

Then inspect the article route and `/rss.xml` in the production preview:

```sh
npm run preview
```

## Edit content with Sveltia locally

Local editing writes directly to the checked-out project; it does not require a
GitHub token.

1. Start the site with `npm run dev`.
2. Open the printed local address with `/admin/`, normally
   `http://localhost:4321/admin/`.
3. Choose **Work with Local Repository**.
4. Grant access to the generated project root, not only the content folder.
5. Create or edit an article and save it.
6. Review the resulting files with Git, run the checks above, and commit them
   through the normal project workflow.

A Chromium-based browser is the supported baseline for the local directory
picker. The browser controls directory permission; if access is denied or
revoked, reload `/admin/` and select the project again. Sveltia does not run a
separate local proxy server in this setup.

## Configure the deployed CMS

Edit `src/integrations/sveltia/config.ts` and replace:

```ts
repo: 'your-github-user/your-repository',
```

with the same `owner/repository` configured in `src/config/site.ts`. The
generated backend targets `main` and offers Sveltia's GitHub token flow. Tokens
are entered by each editor in the CMS and must never be committed to the
repository, configuration, documentation, or environment files.

Before enabling editors, decide who may push to `main`, which branch protections
apply, and whether the project needs a supported OAuth service instead of
personal tokens. Treat `/admin/` as an editing application: it is excluded from
search indexing and public Lighthouse budgets, but it is still publicly
reachable on a deployed static site.

## Formatting and save failures

The generated editor uses Sveltia's native serialization callback with browser
Oxfmt formatting. A formatter or worker failure blocks saving and reports a
recoverable error; retain the edit and retry after fixing the cause. It does
not silently save unformatted output. Use the
[browser formatter reference](../packages/browser-oxfmt/README.md) for supported
options and loading requirements, and the
[existing-site adoption guide](browser-formatter-adoption.md) when migrating an
older site rather than copying over its content model.

## Change article fields

Edit only `src/config/content-models/articles.ts`. The registry passes the model
to both the Astro and Sveltia adapters.

When adding or changing a field:

1. choose whether it is required and whether it needs a default;
2. update existing Markdown files to satisfy the new model;
3. update pages or components that render the value;
4. update or add model, Astro, Sveltia, and preview tests; and
5. run `npm run quality:core` before checking the editor manually.

Do not create a separate CMS YAML schema. A second schema can drift from the
validation applied during builds.

## Test collection code with Vitest

Unit tests run in Vitest, which cannot read populated collections from Astro's
build-time content store. Test transformations with known entries and replace
`getCollection()` when testing a caller. A production build still exercises
the real loader.

### What `astro sync` prepares

`astro sync` runs the collection loaders, generates the `astro:content` types
and collection schemas in `.astro/`, and writes the loaded entries to the build
content store under `node_modules/.astro/`. A green sync proves that the
content config loads. It does not make those entries available to Vitest.

The project's Vitest configuration uses Astro's `getViteConfig()`, which runs
Vite in development mode. With the Astro 7 release this starter installs,
verified with 7.5, a development-mode `getCollection()` reads the store that
`astro dev` writes in `.astro/`. After only `astro sync` or `astro build`, that
store is missing: `getCollection()` logs a warning that the collection does not
exist or is empty and resolves to `[]`. If a development server ran earlier, it
returns that server's snapshot instead, which can differ from the files now on
disk. Either way, an assertion such as "every article has a title" passes over
an empty list. Do not rely on the real `getCollection()` in a unit test.

### Test a transformation with known entries

Keep the rule in a pure function that takes the loaded entries. The starter's
[`src/lib/articles.ts`](../templates/default/src/lib/articles.ts) exports `selectArticles()`, which
drops drafts and orders articles newest first. Articles published on the same
date are ordered by ID, so the order, and the previous and next links built from
it, never depend on the order in which the loader returns files. Its
[unit test](../templates/default/src/lib/articles.test.ts) passes nonempty fixtures and asserts
the exact IDs in order:

```ts
const article = (id: string, publishedAt: string, draft = false) =>
  ({ id, collection: 'articles', data: { title: id, publishedAt: new Date(publishedAt), draft } }) as Article;

// Known, nonempty entries: an unexpectedly empty result cannot equal these expectations.
const fixtures = [
  article('calm-start', '2026-03-14'),
  article('future-draft', '2027-01-01', true),
  article('accessible-by-default', '2026-01-30'),
  article('content-travels', '2026-02-21'),
];

const ids = (entries: readonly Article[]) => entries.map(({ id }) => id);

test('selects published articles newest first from known entries', () => {
  expect(ids(selectArticles(fixtures))).toEqual(['calm-start', 'content-travels', 'accessible-by-default']);
});
```

An empty or reordered result fails this test. Avoid assertions that an empty
list satisfies, such as checking every entry in a loop or only checking that
the result is an array. A second test passes articles that share a date in two
different orders and expects the same ID order from both.

### Replace `getCollection()` when testing a caller

`getArticles()` loads the collection and passes the entries to
`selectArticles()`. Its test replaces the `astro:content` module before
importing the code under test and returns the same fixtures:

```ts
const { getCollection } = vi.hoisted(() => ({
  getCollection: vi.fn<(name: 'articles') => Promise<Article[]>>(),
}));

vi.mock('astro:content', () => ({ getCollection }));

import { getArticleNeighbors, getArticles, selectArticles, type Article } from './articles.ts';

test('reads the articles collection and selects its entries', async () => {
  getCollection.mockResolvedValue(fixtures);

  await expect(getArticles()).resolves.toEqual([fixtures[0], fixtures[3], fixtures[2]]);
  expect(getCollection).toHaveBeenCalledWith('articles');
});
```

A passing test proves that the caller requests the `articles` collection and
applies the selection to the entries it receives. It does not prove that Astro
found the Markdown files, parsed their front matter, or validated them against
the content model, because the fixtures replace all of that. Fixtures are typed
as `Article` by a cast, so keep their fields consistent with the model.

### What still needs a production build

Run the build to check the real loader, schema validation, and rendered pages:

```sh
npm run build
npm run validate:build
```

The build loads every entry and applies the content model, and
`validate:build` checks the required pages and the feed in `dist/`. Run
`npm run test:coverage` for the unit tests. Content tests use the existing
coverage thresholds; do not exclude collection code from coverage to make them
pass.

## Fail the build on invalid collections

Sites often add collections next to the articles, such as services loaded from a
JSON file. Validate them at two levels:

- **Entry rules** check one entry at a time. Put them in the collection schema.
  Astro validates each entry as the loader stores it and stops the build with
  the collection, entry ID and field, such as `services → content-audit` and
  `order`.
- **Collection rules** compare entries or require content to exist, such as
  unique `order` values or at least one service. A schema cannot see other
  entries, and a loader can finish without entries, so check these rules where a
  page loads the collection. A production build renders every static page, and
  an error thrown there stops the build even when the loader produced nothing.

Define the collections next to the generated ones in `src/content.config.ts`,
then add their names to the expectation in `src/content.config.test.ts`:

```ts
import { createAstroCollections } from '@rm-industries/content-model/astro';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';

import { contentModels } from './config/content-models/registry.ts';

export const collections = {
  ...createAstroCollections(contentModels),
  // Required: the services page fails the build when this collection is empty.
  services: defineCollection({
    loader: file('src/data/services.json'),
    schema: z.object({
      title: z.string().min(1),
      summary: z.string().min(1),
      order: z.number().int().positive(),
    }),
  }),
  // Optional: an empty directory is a valid state.
  announcements: defineCollection({
    loader: glob({ pattern: '**/*.md', base: './src/content/announcements' }),
    schema: z.object({ title: z.string().min(1) }),
  }),
};
```

Keep the collection rules in a small module, here `src/lib/collection-rules.ts`:

```ts
type OrderedEntry = { id: string; data: { order: number } };

// Whole-collection rule: a schema validates one entry at a time, so it cannot see two
// entries that share an order value.
export const sortByUniqueOrder = <Entry extends OrderedEntry>(collection: string, entries: readonly Entry[]) => {
  const sorted = [...entries].sort((left, right) => left.data.order - right.data.order);
  const duplicates = Map.groupBy(sorted, ({ data }) => data.order)
    .entries()
    .filter(([, group]) => group.length > 1)
    .map(([order, group]) => `duplicate order ${order}: ${group.map(({ id }) => id).join(', ')}`)
    .toArray();
  if (duplicates.length > 0) throw new Error(`Collection "${collection}" has ${duplicates.join('; ')}.`);
  return sorted;
};

// Whole-collection rule for content a page cannot do without. Some loader problems, such as
// a missing source file, are logged without failing the build and leave the collection empty.
export const requireEntries = <Entry>(collection: string, entries: readonly Entry[]) => {
  if (entries.length === 0) {
    throw new Error(
      `Required collection "${collection}" has no entries. Check its source and the loader messages above.`,
    );
  }
  return entries;
};
```

Apply them in the page that renders the required collection. Leave optional
collections unchecked so that an empty one still builds; this page shows a
message when there are no announcements:

```astro
---
import { getCollection } from 'astro:content';

import Container from '../components/ui/Container.astro';
import BaseLayout from '../layouts/BaseLayout.astro';
import { requireEntries, sortByUniqueOrder } from '../lib/collection-rules';

// Runs while the production build renders this page, so it also catches a loader that
// logged an error or found no source and left the collection empty.
const services = sortByUniqueOrder('services', requireEntries('services', await getCollection('services')));
const announcements = await getCollection('announcements');
---
```

These checks run only because this page is prerendered and every static build
renders it. If you delete the page, add `export const prerender = false` to it,
or switch the site to `output: 'server'` when adding an adapter, the build no
longer runs the checks and an empty or inconsistent collection passes without an
error. Keep each required collection's check in a prerendered page that the site
always has, usually the page that lists the collection, and move the check to
another prerendered page before removing or converting that one.

Test the rules with a few known entries, including a duplicate order and an
empty list, as in [Test collection code with Vitest](#test-collection-code-with-vitest),
so the 100% coverage thresholds still pass. The build then fails
with messages such as:

```text
Collection "services" has duplicate order 2: content-audit, launch-support.
Required collection "services" has no entries. Check its source and the loader messages above.
```

Forge builds this example in a fixture site with
`npm run test:template:collections`. See the
[collection validation fixture](../fixtures/collection-validation/README.md).

### Loader behavior with Astro 7.5

These results come from production builds with Astro 7.5.1, the newest release
in the starter's `^7.4.0` range when this example was verified. Recheck them
after upgrading Astro. The last column shows the result without the collection
rules above.

| Problem in the content                               | Without collection rules                                |
| ---------------------------------------------------- | ------------------------------------------------------- |
| Malformed JSON or YAML, or a custom `parser` throws  | The build fails and names the file.                     |
| An entry does not match the schema                   | The build fails and names the entry and field.          |
| The `file()` source is missing                       | Astro logs an error; the build passes with no entries.  |
| The file holds `[]`, a number, a string or a boolean | Astro logs a message; the build passes with no entries. |
| The file holds `null`                                | The build fails without naming the file or collection.  |
| An item has no `id` or `slug`                        | Astro logs an error and skips that item.                |
| Two entries share an `order` value                   | The build passes.                                       |
| The `glob()` directory is empty or missing           | Astro logs a warning; the build passes with no entries. |

Astro 7.4 only logged a parse error and built the collection without entries.
`requireEntries` turns that case into a failed build as well. It cannot notice a
skipped item while other entries remain, so give every item an `id`.

Locally, Astro caches loaded entries in `node_modules/.astro`. When a `file()`
source disappears, the next local build can still render the cached entries,
while a clean checkout such as CI builds none. Delete `node_modules/.astro`
before building to see what CI sees.

## Media

The default CMS stores uploaded media under `public/assets/` and publishes it
from `/assets`. Add only purposeful assets, keep file sizes appropriate for the
[performance budget](../templates/default/docs/performance-budget.md), and provide useful alternative
text where media conveys meaning. Decorative imagery should use empty
alternative text at its rendering site.

## Recover from an editing problem

- If an article is missing in production, confirm `draft` is `false`, its front
  matter passes `npm run typecheck`, and the file extension is `.md` or
  `.mdx`.
- If the CMS shows the wrong fields, confirm the model is registered in
  `src/config/content-models/registry.ts` and reload the editor.
- If local CMS changes appear in an unexpected directory, revoke the browser's
  directory permission and select the project root again.
- If deployed authentication fails, verify the repository identifier, branch,
  token permissions, and organization access before changing content fields.
- If a save produced an unwanted change, inspect its Git diff and preserve any
  wanted edits before restoring selected changes. Do not discard editor drafts.

For broader command failures, use
[quality checks and troubleshooting](quality-and-troubleshooting.md).

## Editorial publishing release check

The authenticated GitHub check for [#516](https://github.com/rm-industries/forge/issues/516)
is pending for the release maintainer. Forge's generated configuration tests cover the mode mapping.
[Sveltia 5.0.2's workflow tests][upstream-workflow-tests] cover branch creation
and a merge waiting on a simulated GitHub status check.

Before releasing this feature:

1. Generate a site with `--cms-publish-mode editorial` in an authorized GitHub
   test repository. Configure the CMS to target the test production branch.
   Require pull requests and a CI check that runs on content edits. Enable
   auto-merge if exercising the CMS's wait-for-checks behavior.
2. Sign in to the deployed CMS with an editor's repository-scoped fine-grained
   token with Contents and Pull requests read/write access. Save a distinctive
   edit to an existing article. Confirm a draft pull request opens from
   `cms/articles/<slug>` into the configured branch, with the rendered
   `content(articles): update <slug>` title.
3. Move the entry to Ready and try to publish while the required check is
   pending or failing. Confirm the pull request stays open and the configured
   branch still has the original article.
4. Let the check pass, then publish if auto-merge was not queued. Confirm the
   merged change appears on the configured branch. Record the CMS version,
   pull request and CI run links, and merge SHA in the release evidence.

[upstream-workflow-tests]: https://github.com/sveltia/sveltia-cms/blob/v5.0.2/e2e/specs/workflow/editorial-workflow.e2e.js

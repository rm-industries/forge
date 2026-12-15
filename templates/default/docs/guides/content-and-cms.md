# Content and CMS editing

Forge stores article content as Markdown in `src/content/articles/`. Astro and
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

with the same `owner/repository` configured in `src/config/site.ts`. Set
`backend.branch` to the production branch if it differs from `main`. Editors
enter their personal access tokens in the CMS. Keep tokens out of the
repository, including configuration, documentation, and environment files.

### Choose a publishing mode

Pass `--cms-publish-mode editorial` to the generator to use pull requests.
Omitting the flag or passing `--cms-publish-mode direct` uses direct
publishing. To change modes after generation, edit `cmsPublishing.publishMode`
in `src/config/site.ts` and redeploy.

- **Direct** (`direct`) commits published edits to the configured branch.
  Give the editor's fine-grained GitHub personal access token access to the site
  repository with **Contents: Read and write**. GitHub rejects a direct save
  when branch rules require a pull request or otherwise prohibit that editor's
  push.
- **Editorial** (`editorial`) saves an entry to a workflow branch and opens a
  draft pull request. Give the token **Contents: Read and write** and **Pull
  requests: Read and write** on the site repository. The token holder must have
  permission to perform their part of the workflow, including merging if they
  publish from the CMS. [Sveltia's GitHub token instructions][sveltia-github]
  cover organization approval and repository access.

For editorial publishing, require pull requests and your CI status checks on
the production branch. Ensure the required jobs run on pull requests that
change content. Editors can move an entry to Ready and publish it after its
required checks and any separate approvals pass. With GitHub auto-merge
enabled, Sveltia can queue the publish when the required checks are still
running and are the only outstanding condition.
See [GitHub's branch protection guide][branch-protection] and
[Sveltia's editorial workflow guide][sveltia-editorial].

In the verified Sveltia configuration, a new draft for the article
`example-article` opens from `cms/articles/example-article`. The PR title
uses Forge's rendered commit message, such as
`content(articles): update example-article` for an edit to a published
article. Further draft saves update the existing branch and PR.
See [Sveltia's workflow branch naming][workflow-branch] and
[PR title generation][workflow-save].

The `/admin/` editing application is publicly reachable on a deployed static
site. It is excluded from search indexing and public Lighthouse budgets.

[sveltia-github]: https://sveltiacms.app/docs/backends/github#access-token-quick-start
[sveltia-editorial]: https://sveltiacms.app/docs/workflows/editorial
[branch-protection]: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
[workflow-branch]: https://github.com/sveltia/sveltia-cms/blob/v5.0.2/src/lib/services/workflow/branch.js#L169-L176
[workflow-save]: https://github.com/sveltia/sveltia-cms/blob/v5.0.2/src/lib/services/workflow/save.js#L498-L532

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
[`src/lib/articles.ts`](../../src/lib/articles.ts) exports `selectArticles()`, which
drops drafts and orders articles newest first. Its
[unit test](../../src/lib/articles.test.ts) passes nonempty fixtures and asserts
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
the result is an array.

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

## Media

The default CMS stores uploaded media under `public/assets/` and publishes it
from `/assets`. Add only purposeful assets, keep file sizes appropriate for the
[performance budget](../performance-budget.md), and provide useful alternative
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
- If a save produced an unwanted change, use Git to inspect and restore the
  affected content file before committing it.

For broader command failures, use
[quality checks and troubleshooting](quality-and-troubleshooting.md).

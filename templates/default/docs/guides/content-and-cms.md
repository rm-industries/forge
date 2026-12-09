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

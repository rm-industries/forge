# Forge site

This directory is a standalone Astro project and is intentionally excluded from
the parent npm workspace. Install and run all commands from this directory.

Use Node 22.23.4+, 24.15.0+, or 26.x with npm 10.9 or 11.

Normal creation installs dependencies and creates your project lockfile. If you used
`--no-install`, run `npm install` first to create it; use `npm ci` for later installs.
Then use the local scripts below. Every
command resolves tools from this project's dependencies; no global installation
is required.

The template's `.editorconfig` shares UTF-8, LF, final-newline, two-space, and
120-column settings with supported editors and Oxfmt. `oxfmt.config.ts` contains
only formatter-specific behavior such as quote and import ordering.

## CMS save formatting

The admin editor first uses Sveltia's native Markdown serialization, then formats
that output with the published browser formatter in a lazy, self-hosted worker.
The first save downloads the worker and WebAssembly; opening the editor does not.
Builds derive its policy from this project's Oxfmt configuration and
`.editorconfig`, requiring one uniform Markdown policy. Rebuild and redeploy after
changing that policy. Unsupported settings or incompatible engine versions fail
the build rather than silently changing the formatting policy.

Formatting failures display an error, preserve the stored article and keep edits
in the editor. Retry Save after resolving the error; copy edits before reloading.
The generated site needs no Rust toolchain, formatting service, Git hook or
post-save formatting commit. Browser formatting preserves Tailwind class order;
repository Oxfmt can still reorder classes. Native CSS formatting remains enabled.
Field-order rules, Astro semantic validation and Markdown linting remain separate
checks; formatting does not replace them.

Deploy the complete `dist/admin/formatter/` directory, including its relative
worker and generated WASM assets. Serve JavaScript as JavaScript and `.wasm` as
`application/wasm`. A custom Content Security Policy must allow same-origin module
scripts, workers and fetches, and `script-src 'wasm-unsafe-eval'` for WebAssembly.
Broad JavaScript `unsafe-eval` is unnecessary. The asset URLs respect the site's
configured project base path. Preserve the CMS's other style, image and font
permissions when adding a CSP.

To roll back this integration, remove the `registerCustomFormat` call in
`src/components/admin/index.astro` and `cms && sveltiaFormatter()` from `astro.config.ts`.
Keep `cms && admin` and `scripts/admin.ts` to retain the editor route.
Sveltia will then save using its native serialization without browser formatting.

## Start here

The generated documentation is organized by task:

- [Getting started and site configuration](docs/guides/getting-started.md)
  covers installation, local development, branding, identity assets, pages, and
  the first verification pass.
- [Content and CMS editing](docs/guides/content-and-cms.md) covers Markdown
  articles, drafts, Sveltia local mode, deployed editing, shared model changes,
  media, and recovery.
- [Structured data](docs/guides/structured-data.md) explains publisher details,
  page types and JSON-LD validation.
- [Themes and accessibility](docs/guides/themes-and-accessibility.md) covers
  themes, fonts, layout semantics, automated checks, and manual review.
- [Quality checks, dependency updates, and troubleshooting](docs/guides/quality-and-troubleshooting.md)
  explains the validation layers, common failures, Dependabot review, and safe
  support requests.
- [Deployment setup](#deployment-setup) records the selected environments, primary
  CI, hosting prerequisites, credential scope, and how to edit deployment behavior.
- [GitHub Pages details](docs/github-pages.md) covers project sites, custom domains,
  environment protection, and deployment diagnosis for GitHub Pages users.
- [Accessibility review](docs/accessibility-checklist.md) and the
  [Lighthouse performance budget](docs/performance-budget.md) record the
  generated baseline and the manual checks projects must maintain.

## Deployment setup

You own the generated CI YAML. Forge does not regenerate it after bootstrap.
The setup below records your environments and hosting prerequisites.

<!-- Forge inserts the selected deployment plan here during bootstrap. -->

## Vulnerability reporting

When enabled at bootstrap, the build uses `src/config/security.ts` to write
`dist/.well-known/security.txt`. The canonical URL follows Astro's configured
site URL unless you set `canonical`. Keep the listed contacts monitored.
For fixed expiration, update the timestamp, rebuild, and deploy before it
passes. For rolling expiration, each build advances the timestamp by the
configured calendar months. Follow the deployment setup above to renew it
in production. Preserve `dist/.well-known/` in custom deployment pipelines
and verify the public file over HTTPS.

## Command reference

The remainder of this README is the complete command and implementation
reference.

| Command                          | Purpose                                                          |
| -------------------------------- | ---------------------------------------------------------------- |
| `npm run dev`                    | Start Astro's local development server.                          |
| `npm run build`                  | Create the production site in `dist/`.                           |
| `npm run validate:build`         | Validate required output and scan generated text.                |
| `npm run preview`                | Serve the production build locally. Run `build` first.           |
| `npm run typecheck`              | Validate TypeScript, Astro components, content, and diagnostics. |
| `npm run astro:check`            | Run the same Astro diagnostics directly.                         |
| `npm run format`                 | Check formatting with Oxfmt.                                     |
| `npm run format:fix`             | Apply Oxfmt formatting.                                          |
| `npm run lint`                   | Run code, CSS, Markdown, and spelling checks.                    |
| `npm run lint:code`              | Check JavaScript and TypeScript with Oxlint.                     |
| `npm run lint:css`               | Check CSS with Stylelint.                                        |
| `npm run lint:markdown`          | Check Markdown with Markdownlint.                                |
| `npm run spellcheck`             | Check repository text with cspell.                               |
| `npm run audit:unused`           | Detect unused files, exports, and dependencies with Knip.        |
| `npm run lighthouse:ci`          | Build, then enforce Lighthouse budgets on the fresh build.       |
| `npm run lighthouse:ci:prebuilt` | Enforce Lighthouse budgets on the existing `dist/` build.        |
| `npm test`                       | Run the `test:unit` command.                                     |
| `npm run test:unit`              | Run deterministic TypeScript unit tests with Vitest.             |
| `npm run test:a11y`              | Build, then run focused Playwright and axe accessibility checks. |
| `npm run test:coverage`          | Run unit tests and enforce V8 coverage thresholds.               |
| `npm run test:e2e`               | Build, then run browser and accessibility tests with Playwright. |
| `npm run test:e2e:prebuilt`      | Run the Playwright suite against the existing `dist/` build.     |
| `npm run audit`                  | Reject unapproved high-severity dependency vulnerabilities.      |
| `npm run quality:static`         | Run every static-quality and dependency audit.                   |
| `npm run quality:core`           | Run static checks, coverage tests, build, and output validation. |
| `npm run quality`                | Run the complete generated-project quality pipeline.             |

During development, run `npm run dev`. Before committing, run
`npm run quality`. It runs static validation and dependency auditing, unit tests
with coverage thresholds, a production build and generated-output validation,
the complete Playwright and axe suite, and Lighthouse budgets in that order.
Each stage is joined with `&&`, so the command stops immediately and returns a
non-zero status when any stage fails. Browser tests and Lighthouse use Astro's
preview server and derive any deployment base path from the configured canonical
site URL.

Standalone `npm run test:e2e`, `npm run test:a11y` and `npm run lighthouse:ci`
build the site first, so they work from a clean checkout and always check your
latest edit. A failed build stops them before anything is served or audited.
Checks that require a prebuilt artifact end in `:prebuilt`:
`npm run test:e2e:prebuilt` and `npm run lighthouse:ci:prebuilt` test the
existing `dist/` without rebuilding or changing it. `npm run quality` and the
generated CI jobs use them to check the build they already produced.

The complete command is intentionally high cost. Use `npm run quality:static`
for the quickest source-only feedback or `npm run quality:core` for every check
that does not launch a browser. Dependency auditing remains the explicit
`npm run audit` command. CI executes independent source stages in parallel,
then validates a production-like build with browser and Lighthouse checks.

## Continuous integration

The generated `.github/workflows/project.yml` runs on pull requests targeting
`main` and on pushes to `main`. Formatting, code/style/Markdown linting,
spelling, unused-code analysis, Astro diagnostics, and unit coverage report
independently. Build validation, browser tests and Lighthouse check a
production-like build. Deployment publishes that build by default. When
`indexable` or `cms` is false, CI builds and validates a separate deployment
artifact with the selected settings. Deployment requires all applicable checks.
A live Chromium smoke test then verifies the deployed
URL, assets, and mobile layout. There is no aggregate/no-op project job.
Deployment setup, project-site URLs, custom domains, and environment protections
are documented in [`docs/github-pages.md`](docs/github-pages.md).

The workflow installs dependencies with `npm ci`, caches npm downloads using the
lockfile, cancels superseded pull-request runs, serializes deployment runs, and
grants only read access outside deployment. Pull requests receive no secrets or
write permissions. Coverage, production builds, Lighthouse reports, and browser
failure evidence are retained for seven days. All third-party actions use
immutable commit pins.

Security automation is included alongside project CI. CodeQL analyzes the
project's TypeScript and GitHub Actions on pull requests, pushes to `main`, and
a weekly schedule. Dependency review reports introduced dependency risk without
blocking remediation pull requests. A separate scheduled automation workflow
validates workflow syntax with Actionlint and scans GitHub Actions with Zizmor.
Zizmor uploads its findings to GitHub code scanning and fails `Workflow security`
when it finds an issue. The job receives `security-events: write` only for that
upload; all other access remains read-only. `Workflow syntax` and `Workflow
security` run when `.github/**` changes. Because they are path-filtered, do not
configure them as globally required status checks; require both whenever an
automation change causes them to appear.

Dependabot checks npm and GitHub Actions weekly. Minor and patch npm updates are
grouped by production or development scope, while major updates remain separate
for deliberate review. Updates use cooldown periods to avoid adopting newly
released versions immediately. Because pre-1.0 Sveltia minor releases may be
breaking, `@sveltia/cms` updates are kept separate from generic production
dependency groups. Its pull requests must satisfy the compatibility line
declared by `@rm-industries/content-model`; moving to a later minor requires a
tested content-model release first. Routine TypeScript major updates are
deferred until Astro's checker supports them; see
[Upgrade TypeScript](docs/guides/quality-and-troubleshooting.md#upgrade-typescript).
Security updates remain enabled, and every update must pass the complete project
and security workflows before merging.

GitHub chooses the Dependabot run times, distributing update checks across its
available schedule. Forge derives distinct weekly CodeQL and workflow-validation
minutes from the generated package name. This keeps generation reproducible
while preventing every Forge project from starting scheduled work simultaneously.

Playwright builds the site and runs Chromium against Astro's production preview,
not the development server. Its browser coverage exercises desktop and mobile
navigation, article listing/detail flows, article pagination, light and dark
themes, keyboard use, missing-page recovery, metadata, supporting site files,
and content-manager startup. Each test receives a fresh browser context, and
tests use accessible roles and names where the rendered interface provides
them. On failure, Playwright retains screenshots and traces in `test-results/`;
the HTML report is written to `playwright-report/`. CI retains both directories
for seven days, including failed runs.

Accessibility verification combines automation with the dated manual review in
`docs/accessibility-checklist.md`. Repeat that checklist after changing content,
navigation, themes, components, or interactive behavior; automated axe checks
cannot judge every aspect of reading order, language, focus order, contrast, or
alternative-text quality.

Lighthouse CI runs three times each against the production home, article
listing, and article detail pages, then enforces median category scores and
transfer budgets. Its typed runner prefixes those routes with a configured
project path, so local checks exercise GitHub Pages project sites with the same
asset URLs used in production. The measured baseline, headroom, exclusions, and
update rules are documented in `docs/performance-budget.md`. Reports are written
to the generated `.lighthouseci/` directory; CI retains them for seven days even
when an assertion fails.

The configured exclusions cover only generated output, dependency directories,
and tool artifacts. Stylelint's exceptions recognize Tailwind and daisyUI
directives used by `src/styles/global.css`; they do not suppress ordinary CSS
rules. Knip uses its Astro integration without an ignore list, and Oxlint uses
its recommended defaults without project-specific rule suppression.

Vitest coverage includes configuration, shared content-model registration,
Astro and Sveltia integration code, content utilities, URL helpers, theme
configuration, and preview registration. Statements, branches, functions, and
lines must remain at 100%. Add direct positive and negative tests when this
source grows; do not lower thresholds or exclude source merely to make a change
pass. HTML details are written to `coverage/`, which is generated and ignored.
CI enforces the same thresholds and retains the HTML report for seven days,
including when the coverage job fails.

Edit `src/config/site.ts` to change the site name, description, author,
repository, language, navigation, social links, and derived CMS branding.
The shared layout consumes this validated editorial source. Set the canonical
default in `astro.config.ts`; `PUBLIC_SITE_URL` overrides it for an environment.
Application metadata consumes Astro’s resolved site and base. New pages should use `src/layouts/BaseLayout.astro` to inherit
the document shell and canonical metadata.

The canonical URL in Astro configuration may include a pathname for a GitHub Pages project site, such
as `https://owner.github.io/repository`. The Astro configuration derives its
deployment base from that pathname, and shared URL helpers apply it to local
navigation, metadata, supporting files, and assets. Root-hosted and custom-domain
sites use an origin-only URL and therefore have no deployment prefix.

The standalone source template uses `https://example.com` as a valid,
non-production site origin. Projects created by Forge receive the values
selected through the generator input contract.

<!-- Forge inserts the Dependabot label setup here during bootstrap. -->

## Styling and themes

The template uses Tailwind CSS v4 through its Vite plugin, daisyUI, and the
Tailwind typography plugin. Catppuccin Latte is the default light theme and
Mocha is selected automatically for dark color-scheme preferences. All four
Catppuccin flavors are available by setting `data-theme` on the document:

- `data-theme="latte"`
- `data-theme="frappe"`
- `data-theme="macchiato"`
- `data-theme="mocha"`

Global styles live in `src/styles/global.css`; print-safe rules live in
`src/styles/print.css`; and theme configuration lives in `src/themes/`. The
default automatic theme behavior requires no client-side JavaScript. The
[themes guide](docs/guides/themes-and-accessibility.md#change-colors-or-add-a-theme)
explains how to change the supported color schemes.

### Fonts

The template pairs Fira Sans for interface and article text with Fira Code for
code. Both families remain legible at small sizes, have complementary forms,
and are bundled through Fontsource so rendering does not depend on a remote font
service. Only the weights imported by `src/styles/global.css` are included in
the build.

To replace them with other Fontsource families, uninstall both defaults and
install the packages for the new sans-serif and monospace families. For example:

```sh
npm uninstall @fontsource/fira-sans @fontsource/fira-code
npm install @fontsource/inter @fontsource/source-code-pro
```

Then replace the Fontsource imports near the top of `src/styles/global.css` with
the families and weights the site uses:

```css
@import '@fontsource/inter/400.css';
@import '@fontsource/inter/600.css';
@import '@fontsource/source-code-pro/400.css';
```

Finally, update the Tailwind font tokens in the same file:

```css
@theme {
  --font-sans: 'Inter', ui-sans-serif, system-ui, sans-serif;
  --font-mono: 'Source Code Pro', ui-monospace, monospace;
}
```

For a system-font-only site, uninstall the two default Fontsource packages,
remove their CSS imports, and remove the custom family name at the start of each
font token. After either change, run `npm run build` to confirm every imported
weight is installed and bundled.

## Layout primitives

`src/layouts/BaseLayout.astro` supplies the document shell, a keyboard-accessible
skip link, semantic header, main, and footer landmarks, and the shared metadata
components. Page content belongs inside `BaseLayout`; pages must not add another
`main` landmark.

Reusable components are organized by responsibility:

- `navigation/Header.astro` owns the semantic header and outer content boundary;
- `navigation/Navbar.astro` composes branding, responsive menus, configured links, and current-page state;
- `navigation/Footer.astro` renders site identity and optional social links;
- `navigation/Pagination.astro` provides typed previous and next navigation;
- `ui/Container.astro` provides consistent responsive content widths; and
- `ui/Card.astro` provides linked and non-linked daisyUI card surfaces with typed sizing.

The template follows the operating-system light or dark preference and does not
include a theme control. This keeps the default experience functional without
client-side JavaScript; a future control can select any documented `data-theme`
value if a project chooses to persist a visitor preference.

`Pagination.astro` is intentionally not rendered on the starter homepage: the
template does not yet have a paginated collection, and fragment links would be
a misleading demonstration. The content-listing work will compose it with real
previous and next destinations.

## Routes and metadata

The starter includes home, about, article index, article detail, content
manager, and custom 404 pages. The shared article model lives in
`src/config/content-models/articles.ts`; `src/content.config.ts` converts the
model into Astro validation, while the Sveltia configuration converts the same
model into CMS fields. Generic Markdown fixtures live in
`src/content/articles/`. Draft entries are available during local development
but are excluded from production routes and the RSS feed.

The seed articles intentionally include no article images or other binary
media. This keeps generated projects and repository checkouts small and avoids
shipping decorative assets that most projects would immediately replace. Add
purposeful media only when the site needs it, and pair each meaningful image
with context-appropriate alternative text where it is rendered.

Editorial configuration supplies titles and descriptions; Astro configuration
supplies public deployment identity for canonicals, social metadata, feeds,
the manifest, and sitemap references. Replace `public/favicon.svg` and
`public/social-card.svg` when establishing a project identity, and update
`socialImage` in `src/config/site.ts` if the sharing image path changes.
An authored string is a logical public path; an Astro-imported asset uses its
native value so its already-mounted `src` is not prefixed again.
A subpath robots file does not control the origin’s root robots policy; shared
hosting must expose applicable crawler directives at the origin root.

Every HTML page, including `/admin/`, also includes the nonvisual, standard
`generator` metadata value `Forge by RM Industries`. It makes Forge-generated
sites identifiable in page source without adding telemetry, network requests,
client-side JavaScript, accessibility-tree content, or visible branding. This
generated project is owned source: remove or change the element in
`src/components/seo/SeoHead.astro` if you do not want to retain the attribution.

## Content manager

Run the development server and open `/admin/` to use Sveltia CMS. Sveltia
automatically offers its local repository workflow in a supported browser;
select the project root to write content directly to `src/content/articles/`.
Review and commit those file changes normally.

Before deploying the content manager, replace
`your-github-user/your-repository` in
`src/integrations/sveltia/config.ts` with the generated site's GitHub
repository. The default configuration offers Sveltia's token authentication
method but never stores a token in source: each editor supplies a token through
the CMS interface, and Sveltia stores it in that browser. A production project
can replace this with its own supported OAuth configuration.

The generated CMS configuration lives in code rather than a duplicated YAML
file. Change content fields in the shared model, then run `npm run typecheck`
and `npm test` to verify that Astro and Sveltia still derive the same contract.

### Editable pages with one file each

File collections require `@rm-industries/content-model` 1.2.0 or later. Use
them for entries with fixed names, such as business details or page copy.
Sveltia shows each file as an editable entry in the collection.

Create `src/config/content-models/pages.ts`:

```ts
import { defineModel } from '@rm-industries/content-model';

export const pagesModel = defineModel({
  name: 'pages',
  label: 'Pages',
  storage: 'file',
  files: [
    {
      name: 'business',
      path: 'src/content/business.md',
      label: 'Business details',
      fields: {
        summary: { kind: 'string', label: 'Summary', required: true },
        heading: { kind: 'string', label: 'Heading', required: true },
      },
      body: { name: 'body', label: 'Body' },
    },
  ],
});
```

In `src/config/content-models/registry.ts`, import
`{ pagesModel }` from `./pages.ts` and add it to the existing
`defineModels([articleContentModel, publisherContentModel, pagesModel])` call. Create
`src/content/business.md` so Astro can load it at build time:

```markdown
---
summary: A short description of the business
heading: About our business
---

# About our business

Write the full description here.
```

Use `await getEntry('pages', 'business')` from `astro:content` to read the
entry in an Astro page. The file's `name` is the entry ID. Each additional
descriptor in `files` can define its own metadata and Markdown body.

If you opt into the [frontmatter ordering rule](https://github.com/rm-industries/forge/blob/main/fixtures/frontmatter-adoption/README.md),
import `pagesModel` into `.markdownlint-cli2.mjs` and add this override alongside
your existing article override:

```js
{
  filter: ['src/content/business.md'],
  config: { 'forge/frontmatter-order': frontmatterOrderFromModel(pagesModel.files[0]) },
  combine: 'merge',
}
```

Add one override for each Markdown file, using that file's exact
project-relative path and passing its descriptor to
`frontmatterOrderFromModel`. The rule follows the order of that file's
`fields` keys, so `summary` comes before `heading` here. The Markdown body is
separate, and unknown keys follow the modeled keys. JSON files need no
Markdownlint override. Sveltia saves JSON with its native serializer. The
browser Oxfmt integration formats Markdown saves.

## CI ownership

Forge generates validated YAML during bootstrap. Edit your GitHub or GitLab CI
files directly afterward; no Forge CI authoring files or regeneration commands
are retained. Dependabot updates GitHub action pins and npm dependencies.

Both providers include Pages deployment and smoke tests, with the inactive
provider disabled through native CI conditions. Configure Pages and the canonical
site URL before enabling deployment on another provider.

Markdown commands use Markdownlint CLI2 `^0.24.2`. Check your lockfile for the
resolved CLI2 and Markdownlint versions.
The independent front matter ordering plugin is published, but the normal starter
does not enable it. To activate it in a separate reviewed change, follow the
[selective adoption and rollback guide](https://github.com/rm-industries/forge/blob/main/fixtures/frontmatter-adoption/README.md)
with a reviewed published plugin version and a regenerated registry-only lockfile.

## Adapting tests

Your tests and scripts are owned source. Browser accessibility checks discover
public pages from the production build, so replace example articles, About routes
and theme colors freely. Run `npm test`, `npm run build`, `npm run validate:build`
and `npm run test:e2e:prebuilt` after editing. Install Playwright browsers first when needed.
Lighthouse audits the current internal links in `site.navigation`; include routes
that represent your important page types and keep performance/accessibility budgets
appropriate to your product.

Keep CMS configuration/model tests, draft filtering, URL validation, unresolved-token
checks, accessibility and deployment smoke protection. Adapt capability checks when
intentionally removing RSS, relocating the CMS or replacing the content/theme system.
Add keyboard/focus tests for your own interactive components. Starter navigation,
article names and exact palette assertions are tested within Forge instead of being
requirements for your site; Forge's starter test fixtures can serve as examples.

### Check execution

The project workflow keeps named checks visible on every pull request. Nested sites
select their own directory, repository-root files, shared `scripts/`, `config/`,
`packages/` and hidden configuration directories. Independent sibling directories
produce a successful no-op. Root sites conservatively validate all changes. Extend
these editable conditions when adding imports, workspace packages or other inputs
outside the generated site; unknown changes inside an owned input always validate.

Normal pull requests and pushes run browser/accessibility checks in Chromium.
Weekly Tuesday and manually dispatched GitHub runs exercise Chromium, Firefox and
WebKit. Lighthouse runs on pushes, weekly and manual runs, so a selected deployment
still waits for budget validation before publishing. Pull requests avoid repeating
that expensive audit immediately before the merge push. Local `npm run test:e2e`
still runs all three browsers; `npm run lighthouse:ci` remains available locally.
CI browser and Lighthouse jobs download the build job's `dist/` artifact and run
the `:prebuilt` commands, so they check that artifact without rebuilding it.

GitHub's `Validation` result fails if selection or any necessary check fails,
gets cancelled or unexpectedly skips. Require it after observing your own workflow
runs. GitLab uses native pipeline status, matching job/deployment change rules and
an explicit no-op job for unaffected nested sites. To enable weekly GitLab broad
coverage, create a pipeline schedule for your default branch in GitLab; scheduled
and manually started pipelines run every check and browser. Neither provider
publishes from scheduled/manual validation. Existing push-only primary-provider
deployment and post-deployment smoke tests remain the publishing path.

## Isolated browser previews

`npm run test:e2e` and `npm run lighthouse:ci` build the site first; their
`:prebuilt` variants check the existing `dist/`. Playwright and Lighthouse ask
Astro for the production deployment settings and each start their own
foreground preview server at `http://127.0.0.1:4321`, including the configured
mount path. Both read the same `PLAYWRIGHT_PORT` setting to choose another
local port:

```sh
PLAYWRIGHT_PORT=5432 npm run test:e2e
PLAYWRIGHT_PORT=5432 npm run lighthouse:ci
```

The port must be an integer from 1 through 65535; other values stop the check
before a server starts. A check never reuses, stops, or replaces a server that
already holds its port, and it never switches to another port. Instead, it
fails and names the busy port. Stop the other server, such as a forgotten
`npm run preview`, or rerun the check with a free `PLAYWRIGHT_PORT`. Each check
releases its port when it finishes, whether it passes or fails.

To run checks in parallel, for example in separate Git worktrees, give each
worktree its own port. Run Playwright and Lighthouse in the same worktree one
after the other, or give them different ports:

```sh
PLAYWRIGHT_PORT=4400 npm run test:e2e   # first worktree
PLAYWRIGHT_PORT=4500 npm run test:e2e   # second worktree
```

Remote deployment smoke checks
continue to use `DEPLOYMENT_URL` with HTTPS; they neither start a local preview
nor rebuild the deployed artifact.

# `@rm-industries/create-forge`

The Forge project initializer. This reference describes the intended create-forge
2.0 generation contract. The published stable release is currently 1.3.0; check
[available versions](https://www.npmjs.com/package/@rm-industries/create-forge?activeTab=versions)
before requesting 2.0. Its examples apply once that version is available.

npm resolves the primary command to this scoped package:

```sh
npm create @rm-industries/forge
```

The initializer accepts interactive answers, documented defaults through
`--yes`, or a fully specified set of flags. Run `create-forge --help` for the
complete input contract. Unless disabled with `--no-install` or `--no-git`, it
runs `npm install` and initializes a `main`-branch Git repository after files are
created. It never stages files, reads Git identity, or creates a commit.

By default, the destination is both the generated project root and repository
root. To add a Forge site to an existing repository without replacing unrelated
files, pass the site directory as the destination and identify the repository
root separately:

```sh
npm create @rm-industries/forge website -- --repository-root .
```

Forge writes the application into `website/`, places repository-owned GitHub
configuration in the root `.github/` directory, installs dependencies inside
`website/`, and initializes Git at the repository root when needed. Generated
workflow execution paths, artifact paths, and Dependabot settings
are adjusted for the nested project automatically. Workflow files are named
`website-project.yml`, `website-security.yml`, and `website-automation.yml` for
this example, leaving existing unprefixed workflows untouched. Override the
prefix with `--ci-prefix docs-site`. Prefixes contain lowercase letters, numbers,
and single hyphens, with a maximum length of 80 characters. A standalone project
keeps the unprefixed workflow names unless a prefix is explicitly provided.
Existing shared configuration, such as Dependabot settings, is preserved. Forge
reports the configuration it skipped so you can integrate it manually.

The selected template is copied with dotfiles and file modes intact. Forge
customizes only reviewed metadata files and refuses parent-traversal paths,
symbolic-link collisions, filesystem roots, and unconfirmed non-empty
destinations. If copying or customization fails, files created by that
invocation are removed and overwritten files are restored from temporary
backups. The error includes recovery guidance if automatic rollback is
incomplete.

Installation and Git commands inherit the terminal so their progress and errors
remain visible. A failed or interrupted command exits non-zero and leaves the
generated project in place with instructions to inspect and retry it.

After successful creation, Forge reports the created path, whether dependency
and Git setup ran or was skipped, and only the commands still needed to start
development. Output remains readable when color is disabled and contains no
telemetry or promotional messages.

## CLI inputs and defaults

Use the interactive prompts, `--yes` defaults, or explicit flags. Non-interactive
execution without `--yes` requires a destination and every identity/install/Git
value; incomplete input fails before generation. `--help` and `--version` are
available without creating a project.

| Input                    | Flag                           | Default with `--yes`                                         |
| ------------------------ | ------------------------------ | ------------------------------------------------------------ |
| Destination              | positional directory           | Current directory (`.`)                                      |
| Starter                  | `--starter`                    | `default` (also accepts `minimal`)                           |
| Theme preset             | `--theme`                      | `catppuccin` (also accepts `custom`)                         |
| Color schemes            | `--color-scheme`               | `system` (also accepts `light` or `dark`)                    |
| Package name             | `--name`                       | Destination basename                                         |
| Site name                | `--site-name`                  | Humanized package name                                       |
| Description              | `--description`                | `A content-driven website built with Forge`                  |
| Author                   | `--author`                     | Empty                                                        |
| Canonical URL            | `--url`                        | `https://example.com`                                        |
| Repository               | `--repository`                 | Empty; otherwise `owner/repository`                          |
| Publisher kind           | `--publisher`                  | `organization` (also accepts `person` and `local-business`)  |
| CMS publishing           | `--cms-publish-mode`           | `direct` (also accepts `editorial`)                          |
| Dependency install       | `--install` / `--no-install`   | Enabled                                                      |
| Git initialization       | `--git` / `--no-git`           | Enabled                                                      |
| Repository root          | `--repository-root`            | Destination                                                  |
| Workflow filename prefix | `--ci-prefix`                  | Derived from nested project path; none for a standalone site |
| CI providers             | `--ci-providers`               | `github`                                                     |
| Primary CI               | `--primary-ci`                 | GitHub when enabled, otherwise GitLab                        |
| Generated CI Node major  | `--node-version`               | `26` (also accepts `22` or `24`)                             |
| Deployment environments  | Repeatable `--deployment` JSON | Primary provider's default Pages deployment                  |

For example, after 2.0 is published:

```sh
npm create @rm-industries/forge@2.0.0 my-site -- --yes --site-name 'My site' --url https://example.com
```

Review defaults before deploying; the example URL and empty repository are
placeholders. `--no-install` skips installation, while provider-specific lockfile
resolution can still require network access as described below. Install with
`npm install` when preparing a new consumer dependency graph and commit your
project's lockfile. Use `npm ci` to reproduce that graph afterward. Keep generated
files as owned source; regeneration is not an upgrade strategy.

The CLI supports Node `^22.23.4 || ^24.0.0 || ^26.0.0` and
npm `^10.9.0 || ^11.0.0`. Generated projects require Node 24.15.0 or newer on Node 24 for Stylelint.

Both starters write the publisher kind to `structuredData.kind` in
`src/config/site.ts`. See the generated `docs/guides/structured-data.md` for
optional business details, CMS overrides and JSON-LD validation.

## Themes and color schemes

`--theme` picks the starter palette and `--color-scheme` the schemes the site
supports. Each flag defaults independently, so `--theme custom` alone follows the
operating system and `--color-scheme light` alone uses Catppuccin. Both
starters accept every combination. `system` switches palettes with the visitor's
light or dark preference in CSS alone; `light` and `dark` ship one fixed palette.
Generated projects keep their palette settings in `src/themes/site-theme.ts`,
which also drives the browser theme color and the web app manifest. The generated
`docs/guides/themes-and-accessibility.md` explains how to change them later.

### Catppuccin preset

The default preset uses [Catppuccin](https://catppuccin.com/) through
`@catppuccin/daisyui`. `system` follows the operating system between Latte and
Mocha and keeps Frappé and Macchiato available as explicit `data-theme`
selections. `light` ships only Latte and `dark` only Mocha.

### Custom preset

`--theme custom` ships two independently designed neutral palettes,
`neutral-light` and `neutral-dark`, as native
[daisyUI theme](https://daisyui.com/docs/themes/) blocks in one editable
`src/styles/themes.css`. The project has no Catppuccin files, dependencies or
guidance. To change colors later, paste CSS from the
[daisyUI theme generator](https://daisyui.com/theme-generator/) over a block and
update that palette's browser color in `src/themes/site-theme.ts`; no Forge
command is needed. `light` ships only `neutral-light` and `dark` only
`neutral-dark`, and the generated theme guide explains how to add or remove a
scheme later. To adopt custom palettes in an existing project by hand, follow
[the themes guide](../../docs/themes-and-accessibility.md#adopt-custom-palettes-in-an-existing-project).

## Minimal starter

Use `--starter minimal` to generate a one-page site with the same themes,
metadata, sitemap, quality checks, and deployment options. The default starter
includes articles, About, RSS, and Sveltia CMS. The `--cms-publish-mode` flag
applies to the default starter.

```sh
npm create @rm-industries/forge business-site -- --yes --starter minimal --site-name 'Example Business' --url https://example.com/business/
```

Edit `src/pages/index.astro` for the homepage and `src/config/site.ts` for site
identity. Follow the generated README for the selected deployment target.

## Security contact file

Opt in during interactive setup or pass `--security-txt` with one or more
`--security-contact <uri>` flags. Choose a future RFC 3339
`--security-expires <timestamp>` or use `--security-rolling <months>` to
recalculate expiration on each build (2 to 12 calendar months, suggested 6).
Contacts are published in the order supplied. Publication requires an HTTPS
site at the host root. Review `src/config/security.ts` and follow the generated
deployment guide to keep the public file current.

## CI generation

Select providers during bootstrap with `--ci-providers github,gitlab` or
`--ci-providers gitlab`. `--primary-ci` selects the authoritative provider;
GitHub is primary when enabled unless overridden. Both providers include Pages
deployment and deployed-site smoke tests; the inactive provider retains these
jobs with native disabled conditions. Edit the native deployment conditions to
enable the selected provider. Enable Pages on that host and update the canonical site
URL before switching. GitLab Pages requires GitLab 17.9 or newer.

For an explicit native Pages environment, pass `--deployment` with a JSON object:

```sh
npm create @rm-industries/forge website -- \
  --ci-providers github,gitlab --primary-ci github \
  --deployment '{"name":"staging","sourceBranch":"dev","target":"github-pages","url":"https://example.com/site"}'
```

The environment name and source branch are independent. The optional deployment URL
also sets the generated site's canonical URL and build base path, then becomes the
smoke-test URL. Omit it to use `--url` for the site and the provider's deployment
URL for smoke tests. Configure custom domains on the hosting provider before
using them. GitHub environment approval and branch restrictions are configured
in repository settings separately; use a name that matches those settings.

Each deployment environment requires its own source branch and destination. Native Pages requires a matching primary
CI: `github-pages` with GitHub or `gitlab-pages` with GitLab. Explicit deployments
omit incompatible secondary-provider deployment jobs and explain why in generated
comments. The default without `--deployment` retains both native Pages standby
jobs. Validation includes main and the selected source branch; deployment only
runs for the selected branch after the project checks pass, never for pull requests.
GitLab deployments serialize using an environment/target resource group. GitHub
project workflows for a custom source branch disable npm caching to keep
artifact-producing installs independent.

The flag is repeatable. See [multiple deployment environments](#multiple-deployment-environments)
for branch and destination constraints.

### Prefixed GitLab Pages

GitLab Premium or Ultimate projects with an available parallel deployment slot can
opt in to a persistent prefixed deployment:

```sh
npm create @rm-industries/forge website -- \
  --ci-providers github,gitlab --primary-ci gitlab \
  --deployment '{"name":"staging","sourceBranch":"dev","target":"gitlab-pages","pathPrefix":"staging","url":"https://example.gitlab.io/site/staging/"}'
```

Use the actual Pages URL, including the project path when applicable and the final
prefix. Forge uses this URL for the site's build paths and smoke tests. Prefixes
must be lowercase, at most 63 characters, and start/end with a letter or digit;
internal hyphens and periods are allowed. Forge rejects values GitLab would silently
normalize. Avoid prefixes that shadow existing routes in the main site.

The generated job uses `pages.path_prefix` and `pages.expire_in: never`, so it can
remain deployed alongside the root site. Selecting a prefix explicitly asserts that
your GitLab plan supports parallel Pages. Ordinary Pages remains unchanged and
requires no paid parallel deployment feature. Repeat `--deployment` to generate several environments on separate branches.
See [GitLab parallel Pages](https://docs.gitlab.com/user/project/pages/parallel_deployments/)
for plan requirements, namespace slots, and route conflicts.

## Cloudflare Pages

Cloudflare Pages can use either GitHub or GitLab as primary CI:

```sh
npm create @rm-industries/forge website -- \
  --ci-providers github,gitlab --primary-ci github \
  --deployment '{"name":"production","sourceBranch":"main","target":"cloudflare-pages","project":"example-site","url":"https://example-site.pages.dev"}'
```

Create the Direct Upload project in Cloudflare first. Set its production branch to
match `sourceBranch`; otherwise Wrangler creates a preview deployment instead of
updating the project's production URL. Configure a custom domain before using it
as `url`. An explicit public URL is required for Cloudflare in this iteration and
sets the site's canonical build path as well as the smoke-test URL.

Configure `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in the primary CI. Use a
token with Cloudflare Pages Edit permission scoped to the intended account. On
GitHub, store these as secrets on the generated deployment environment and configure
its branch restrictions. On GitLab, use masked, protected, environment-scoped variables
for the deployment environment and protect its source branch. Do not expose the
token to pull/merge requests or validation jobs. The smoke job does not need the Pages API token.

Wrangler's bootstrap version range comes from create-forge's development dependencies,
maintained by Forge's existing Dependabot configuration and captured during packaging.

When Cloudflare is selected, Forge adds Wrangler to the site's development dependencies
and asks npm to resolve the site's lockfile. This requires registry access even with
`--no-install`; that flag skips dependency installation, not lockfile resolution.
If resolution fails, Forge restores the files it changed. The existing npm Dependabot
entry covers Wrangler along with the site's other dependencies. A Wrangler-only Knip
exclusion accounts for the deployment job invoking its locked executable by path.

Deployment installs the locked site dependencies with lifecycle scripts disabled,
then uses Wrangler to upload the validated build artifact without rebuilding.

Both generated CIs contain the Cloudflare deploy and smoke jobs; the secondary CI
keeps them disabled with native conditions. To switch, enable its branch conditions
and disable the previous primary's deployment conditions. GitHub's publishing
workflow disables npm caching; GitLab serializes deployments per environment/project.
Wrangler metrics are disabled. The deploy job checks that the Pages project already exists as Direct Upload and
its production branch matches before uploading. Forge does not create or reconfigure projects.

See [Cloudflare Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
for project setup and [Direct Upload from CI](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)
for credentials.

Generated projects receive validated YAML that they own and edit directly. CI
builders and Zod schemas stay internal to create-forge; no CI TypeScript, retained
configuration, regeneration commands, or authoring dependencies are delivered.
Existing npm scripts remain the local development interface.

Bootstrap action pins mirror Forge's Dependabot-maintained workflows at package
build time. Consumer Dependabot keeps the resulting YAML up to date independently.
See [CI generation](../../docs/ci-providers.md) for provider behavior, pin provenance
and nested repository ownership.

## Generated CI runtime

Consumers run one Node major in CI, selected with `--node-version 22`,
`--node-version 24`, or `--node-version 26` (the default). Forge retains its
compatibility matrices to verify the supported runtime range. Consumers do not
receive a compatibility job.

## Multiple deployment environments

Repeat `--deployment` for production and staging on separate branches. Every name,
source branch and destination must be unique, and each environment needs an explicit
public URL. Cloudflare environments need separate existing Direct Upload projects;
GitLab Pages environments need distinct prefixes (one can use the root deployment).
GitHub Pages supports one destination per repository.

GitHub branch names must be distinct ignoring case, including `main`.
`FORGE_DEPLOYMENT` selects the branch's entry in `site-urls.json`.
Browser and Lighthouse checks use a production-like build. If either deployment
flag is false, CI builds and validates a separate artifact for deployment.
Deploy and smoke jobs are named by environment, use the validated artifact, and run
only for their selected source branch on the primary CI. Pull/merge requests validate
against their target branch's URL but do not deploy. Locally, Astro prefers
`production`, then the first key. Forge puts the environment on `main` first.
Set `FORGE_DEPLOYMENT` to select a key or override the address temporarily with
`PUBLIC_SITE_URL`. An unknown key still fails. Local overrides allow HTTP on localhost.

Edit addresses in `site-urls.json`. Keep branch conditions and named deploy/smoke
jobs in the consumer-owned YAML.

Generated sites include deployment setup in their `README.md` with their selected environments, source
branches, primary CI, workflow locations and provider setup requirements. The guide
records bootstrap choices; it is consumer-owned documentation, not retained Forge
configuration. Update it alongside the YAML when changing deployment behavior.

### Protect staging

```sh
npm create @rm-industries/forge website -- \
  --ci-providers github --primary-ci github \
  --deployment '{"name":"production","sourceBranch":"main","target":"cloudflare-pages","project":"example-live","url":"https://example.com"}' \
  --deployment '{"name":"staging","sourceBranch":"dev","target":"cloudflare-pages","project":"example-stage","url":"https://stage.example.com","syncBranch":true,"smokeHeaders":{"CF-Access-Client-Id":"CF_ACCESS_ID","CF-Access-Client-Secret":"CF_ACCESS_SECRET"}}'
```

Forge selects the deployment named `production`, otherwise the one on `main`.
If neither matches, all deployments use non-production defaults. This selection
does not depend on argument order or query the remote default branch.

- `indexable` and `cms` are independent booleans. Both default to true in
  production and false elsewhere. Set `"indexable":true` for a public preview
  or `"cms":false` to omit production admin and formatter assets. Enabling
  staging CMS still edits the configured CMS branch, potentially production.
  The minimal starter has no CMS.
- `smokeHeaders` maps request headers to CI secret **names**. Provision the
  Cloudflare Access service token separately and use the final HTTPS URL.
  Use unique GitHub environment secrets only. Missing environment secrets
  can fall back to repository or organization secrets with the same names.
  On GitLab use masked, protected variables scoped to the exact environment.
  Reserve the `CI_` prefix for predefined GitLab variables. Restrict
  access to the deployment branch. Never paste credentials into the command.
  Set `SMOKE_TRUSTED_ORIGIN` alongside those secrets to the approved HTTPS
  origin without a path. Verify and reauthorize host or port changes separately.
- `syncBranch` defaults to false. Enable it on a non-production deployment
  with a separate production source and GitHub as primary CI. Allow Actions to
  create pull requests. Production pushes open or reuse a sync PR into staging.
  On GitLab, omit this option and open merge requests manually. Promote staging
  to production with a merge commit, never a squash or rebase.

For existing sites, follow the [manual upgrade guide](https://github.com/rm-industries/forge/blob/main/docs/upgrades.md#add-deployment-safeguards).

## Fresh dependency delivery

The generator bundles versioned template source without a template lockfile. Normal
creation runs `npm install` and validates the resulting project lock before optional
Git initialization. Ordinary `--no-install` creation leaves no lock: run `npm install`
before using `npm ci`. Cloudflare retains its networked lockfile-only preflight.
Installation failures preserve generated source; retry `npm install` in that directory.

New dependencies resolve inside the bundled ranges and their published peers. npm
may report a peer conflict instead of searching every older compatible package;
inspect the reported package/peer versions rather than forcing an invalid graph.
Commit the resulting lockfile and review later updates in your own project.
A newer generator never migrates existing source or locks. Old generator versions
retain their own ranges and pins, so a corrective release cannot remotely repair
them; choose a reviewed newer generator for new sites or update an existing site's
own dependencies deliberately.

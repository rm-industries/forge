# Quality checks, dependency updates, and troubleshooting

Forge provides fast focused commands and one complete release-blocking command.
Run commands from the generated project root.

## Choose the right check

```sh
npm run quality:static
npm run quality:core
npm run quality
```

- `quality:static` checks formatting, code, CSS, Markdown, spelling, unused code,
  types, and Astro diagnostics.
- `quality:core` adds coverage-enforced unit tests, a production build, and
  required-output validation.
- `quality` adds Playwright browser/accessibility tests and Lighthouse budgets.

Use the focused command while developing and run `npm run quality` before
requesting review. The complete pipeline stops at the first failure.

## Fix common failures

### Installation fails

Confirm the Node.js and npm versions satisfy `package.json`, then retry the
committed graph:

```sh
npm ci
```

Do not delete or regenerate `package-lock.json` merely to bypass an error. If a
dependency intentionally changes, use npm to update the manifest and lockfile
together and review the resulting install scripts and package contents.

### Formatting or linting fails

Apply the available safe fixes, then rerun the reported check:

```sh
npm run format:fix
npm run lint:code:fix
npm run lint:css:fix
npm run lint:markdown:fix
```

Spelling, type, accessibility, and behavioral failures require a deliberate
source or dictionary change; do not suppress them without documenting why.

### Type checking or Astro diagnostics fail

Run `npm run typecheck` and `npm run astro:check` separately for focused output.
Check content front matter, import paths, component props, and the shared content
model before changing compiler settings.

### A browser test fails

Install the browser version required by the committed Playwright package when
working on a new machine:

```sh
npx playwright install chromium
```

Rerun `npm run test:e2e`. Screenshots and traces are written to
`test-results/`; the HTML report is written to `playwright-report/`. Both are
generated and ignored. CI retains them for failed runs.

### A preview port is busy

Browser and Lighthouse checks start their own preview at port 4321 and fail
when another process holds that port. They do not reuse, stop, or replace that
process. Stop it, or rerun the check with a free port such as
`PLAYWRIGHT_PORT=5432 npm run test:e2e`. The same setting applies to
`npm run lighthouse:ci`. Give parallel worktrees different ports.

### Lighthouse fails

Run `npm run lighthouse:ci` and inspect `.lighthouseci/`. Confirm the test used
the production build, then compare the failing route and resource type with
the [performance budget](../performance-budget.md). Follow the Turnstile example
to measure and review a change in an existing or new site before adjusting limits.

### The build succeeds but output is incomplete

Run `npm run validate:build`. It verifies the required pages and supporting
files and scans generated text for unresolved starter values. Add an output to
the validator when introducing a route that is part of the public contract.

### GitHub Pages does not deploy

Open the `Project Continuous Integration` workflow first. Deployment depends
directly on every applicable source and artifact check. If they pass, inspect
the `github-pages` environment, Pages source, branch restrictions, URL
configuration, and deploy job. Follow the [GitHub Pages guide](../github-pages.md)
rather than bypassing a failed dependency.

## Review dependency updates

Dependabot proposes npm and GitHub Actions updates. Before merging one:

1. read the upstream release notes and security advisory;
2. confirm the supported Node.js range and licenses remain acceptable;
3. review changes to `package.json` and `package-lock.json` together;
4. keep Sveltia updates within the exact content-model compatibility range;
5. run `npm run audit`, `npm run quality`, and any affected manual check; and
6. review the project checks and all security findings before merging.

CodeQL and dependency findings report through GitHub code scanning and
Dependabot alerts rather than blocking ordinary pull requests. Actionlint and
Zizmor block workflow changes with syntax or security defects. `npm run audit`
remains an explicit release gate and must pass—or use a reviewed, justified,
time-bounded exception—before publishing a release.

Do not widen `@rm-industries/content-model` peer compatibility inside a
generated project. Forge publishes tested content-model compatibility first,
then template dependency automation can adopt it. Existing generated projects
remain owner-maintained source and do not receive template files automatically.

High-severity audit exceptions are documented narrowly in `audit-ci.jsonc` and
`docs/performance-budget.md`. Review their expiry and exposure; do not copy an
exception to silence an unrelated advisory.

## Upgrade TypeScript

`npm run typecheck` runs Astro's checker, `@astrojs/check`, which declares the
TypeScript majors it supports as a peer range. Until that range includes the
next TypeScript major, a routine major update cannot install cleanly.
`.github/dependabot.yml` therefore ignores only `version-update:semver-major`
for `typescript`. TypeScript minor and patch updates, security updates, and all
other dependency groups continue as usual.

Check whether the checker supports a newer major before upgrading:

```sh
npm view @astrojs/check@latest peerDependencies.typescript
npm view typescript@latest version
```

When the peer range includes the new major, upgrade the toolchain and lockfile
together in one change:

```sh
npm install --save-dev typescript@<major> @astrojs/check@latest
npm ci
npm ls typescript
npm run typecheck
npm run quality
```

`npm ci` confirms that a clean install succeeds from the updated lockfile
without peer dependency errors, and `npm ls typescript` should report a single
version. Fix any new compiler errors in the same change. Then remove the
`typescript` entry from the npm `ignore` list in `.github/dependabot.yml` so
Dependabot proposes future majors again, or keep it and record why the
restriction still applies. Revisit the restriction whenever a TypeScript major
or an `@astrojs/check` release ships.

## Ask for help safely

When reporting a reproducible problem, include the Node.js and npm versions,
operating system, exact command, error output, and the smallest safe reproduction.
Remove tokens, repository secrets, private URLs, and unpublished content. Follow
the upstream Forge `SECURITY.md` process for vulnerabilities rather than opening
a public issue.

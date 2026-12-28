# Changelog

All notable changes to `@rm-industries/create-forge` are documented here.

## 2.4.0

- Choose a one-page site with `--starter minimal`. The default starter still
  includes articles and the CMS.
- Configure custom daisyUI themes, light-only or dark-only sites, and structured
  data for generated pages.
- Configure public site URLs and safer defaults for non-production deployments.
  Cloudflare Pages setup now names the Wrangler project and checks deployment readiness.
- Prepare new GitHub repositories for dependency review and Dependabot.
- Isolate Playwright and Lighthouse previews and wrap long navigation titles.
- Generated projects pin `domutils` 4.1.2 under `css-select` 6 to address two
  high-severity advisories in SVG processing.
- Existing sites need no migration. These changes apply to newly generated projects.

## 2.3.0

- Generate sites with content-model `^1.2.0`, which supports named Markdown and
  JSON singleton files in Astro and Sveltia.
- Select direct or editorial Sveltia publishing with `--cms-publish-mode`.
  Direct publishing remains the default.
- Generate sites with browser-oxfmt `^0.1.5` and Oxfmt `>=0.82.0 <1.0.0`.
  Update the formatter packages together to preserve exact engine compatibility.
- Existing projects require no migration. Adopt the updated dependencies and
  configuration in each project when you need the new options.

## 2.2.0

- Generate new sites with Sveltia CMS `^5.0.2` and content-model `^1.1.15`.

## 2.1.0

- Include an editable `AGENTS.md` in new sites with stack conventions, source
  entry points, and focused verification commands. Existing sites require no
  migration.

- Update Lighthouse CI and Markdownlint CLI2 in the default template to clear
  high-severity development dependency advisories on fresh installs.

## 2.0.0

- Breaking source contract: configure public deployment settings in Astro configuration,
  keeping `PUBLIC_SITE_URL` and CLI URL inputs. Editorial site configuration no longer
  exposes `url`; existing sites migrate their owned source deliberately. Logical
  route prefixing no longer accepts already-mounted paths.

- Bundle versioned template source with bounded model/CMS and browser/CLI formatter
  ranges, resolving fresh dependencies through npm during normal creation. Successful
  creation includes the consumer's own validated lockfile; later CI uses `npm ci`.
- Breaking: ordinary `--no-install` output no longer contains a lockfile. Run
  `npm install` before `npm ci`. Cloudflare still performs networked lockfile-only
  preflight even with `--no-install`; installation still precedes Git initialization.
- Breaking: require Node 22.23.4 or newer on Node 22, or supported Node 24/26,
  with npm 10.9 or 11. Update Node before using this generator.
- Upgrade generated projects to Stylelint 18 and standard config 41. On Node 24,
  generated projects require 24.15.0 or newer.
- Check the served CMS formatter policy against the installed browser engine so
  compatible engine upgrades work with fresh installs.
- Refresh CLI dependencies and use Oxfmt 0.78 to format generated CI files.
- Compatible authoring refreshes within unchanged ranges do not release the generator.
  Candidate checks and published-stable daily/weekly monitoring cover fresh installs.
- Existing projects are not migrated or overwritten. Owners retain their source and
  lockfiles; a corrective generator cannot remotely repair old generators or sites.

## 1.3.0

- Format CMS saves after Sveltia's native serialization using published browser-oxfmt
  0.1.2 and a lazy, self-hosted worker. Derive options from the project's Oxfmt and
  EditorConfig policy at build time; reject unsupported policies and preserve unsaved
  edits when formatting fails. Browser formatting preserves Tailwind class order.
- Bootstrap with content-model 1.1.10, Sveltia CMS 0.251.0 and matching Oxfmt 0.74.0.
  Include development and production formatter assets with project-path support.
- Generate affected-site checks and an aggregate validation result for GitHub CI,
  with Chromium pull-request checks and full scheduled/manual browser coverage.
  Apply corresponding path-aware GitLab rules and keep deployment inputs intact.
- Update starter dependencies and Markdownlint CLI2 integration. Keep starter identity
  fixtures separate from consumer tests so customized routes and content retain
  useful validation.
- Existing generated projects remain owned source and are not modified by this release.
  Adopt formatter wiring and dependency changes through a reviewed source/lockfile
  migration; existing content needs no schema or field-order migration.

## 1.2.0

- Configure named deployment environments through repeatable `--deployment` inputs,
  with one environment per source branch, explicit public URLs and primary-CI gating.
- Deploy validated artifacts to existing Cloudflare Pages Direct Upload projects from
  either GitHub or GitLab CI, using a locked site Wrangler dependency and scoped secrets.
  Cloudflare bootstrap resolves its lockfile through npm, including with `--no-install`.
- Support persistent GitLab Pages path prefixes with explicit Premium/Ultimate opt-in,
  matching build paths and smoke URLs. Preserve straightforward native Pages defaults.
- Select branch-specific canonical URLs for builds and validation, and deliver deployment
  setup instructions in the generated project's README without retaining Forge configuration.
- Admit generated GitLab validation jobs into merge-request pipelines and offer manual
  GitHub automation checks alongside independent security and syntax jobs.
- Keep deployed-smoke artifact uploads scoped to browser/test evidence instead of the
  project directory. Existing generated projects remain consumer-owned and unchanged.

## 1.1.2

- Bootstrap projects with content-model 1.1.7 and Sveltia CMS 0.236.0.

## 1.1.1

- Bootstrap projects with content-model 1.1.6 and Sveltia CMS 0.235.1.

## 1.1.0

- Bootstrap validated GitHub and GitLab CI with matching project checks, deployment,
  smoke tests and provider-specific reporting.
- Select the primary CI and Node version through CLI options; the secondary
  provider retains disabled deployment jobs for a later migration.
- Bootstrap within an existing repository with derived workflow prefixes and an
  explicit override, preserving existing shared GitHub configuration.
- Generate formatted, consumer-owned YAML with current action pins and
  deterministic security schedules, without retaining CI configuration files.

## 1.0.3

- Add `--repository-root` so Forge can generate a site inside an existing
  repository while preserving unrelated files and placing repository-owned
  GitHub configuration at the repository root.
- Configure generated workflows, artifacts, dependency installation,
  Dependabot, and Git initialization for the selected nested project without
  changing the existing root-level generation behavior.
- Generate projects with `@rm-industries/content-model@1.1.5` and Sveltia CMS
  0.228.0 using their published, validated compatibility range.
- Existing generated projects are unchanged. Use the new initializer when
  scaffolding a nested site or adopt the generated changes manually.

## 1.0.2

- Generate projects with the published `@rm-industries/content-model@1.1.0`,
  including the new reference-field capability.
- Preserve Sveltia collection generation by explicitly passing each content
  model to the adapter without forwarding the array index as adapter options.
- Existing generated projects are not modified automatically. Projects that
  update to content-model 1.1.0 should adopt the same explicit adapter callback.

## 1.0.1

- Generate projects with `@rm-industries/content-model@1.0.1` and Sveltia CMS
  0.207.1, using the newly validated content-model peer combination.
- Refresh the generated Astro, sitemap, browser-testing, formatting, linting,
  styling, and unused-code tooling dependencies to their reviewed compatible
  releases.
- Use GitHub's commit-bound `$/` syntax for generated repository-local actions,
  with a narrow Actionlint compatibility rule until Actionlint recognizes the
  new GitHub syntax.
- Update the generated Lighthouse audit policy for the current development-only
  advisory while retaining its explicit expiry and threat-model rationale.
- The Forge CLI is unchanged. Existing generated projects are not modified
  automatically; maintainers may adopt these template updates individually or
  regenerate after reviewing their owned-source customizations.

## 1.0.0

- Promote the reviewed CLI, deterministic project materialization, and bundled
  default template to the first stable release without command-line contract
  changes from `1.0.0-rc.2`; no CLI migration is required.
- Generate an accessible Astro article site with Sveltia CMS, stable
  `@rm-industries/content-model@1.0.0`, RSS and sitemap output, local fonts,
  DaisyUI themes, comprehensive quality checks, security automation, and a
  gated GitHub Pages deployment.
- Support Node.js 22.22.2/24/26 and npm 10/11. Other package managers and older
  Node.js versions are unsupported; Windows and WSL remain best effort for v1.
- Generated projects are owned source and are not updated automatically by
  later Forge releases. Report reproducible defects and feature proposals
  through Forge GitHub Issues, and report vulnerabilities privately through the
  repository security policy.

## 1.0.0-rc.2

- Correct the generated GitHub Pages workflow annotation so its reviewed
  `actions/deploy-pages` commit is identified as the exact `v5.0.0` release.
- Keep action commit pins available for Dependabot updates; workflow-security
  validation, rather than the template verifier, detects stale annotations.
- Existing generated projects have no runtime or CLI migration. They may update
  the annotation from `v5` to `v5.0.0`, or regenerate after reviewing local
  customizations.

## 1.0.0-rc.1

- Bundle the release-candidate `@rm-industries/content-model@1.0.0-rc.1`
  integration and its tested `@sveltia/cms@0.203.2` peer.
- Add nonvisual Forge generator metadata to generated pages so public sites can
  identify their origin without changing visible content.
- Ignore Playwright, Lighthouse, and browser-test output in generated projects.
- Standardize generated Dependabot pull-request labels and expand the generated
  Playwright configuration for explicit browser compatibility runs.
- Freeze and document the supported command-line interface, prompts, defaults,
  validation behavior, exit codes, and Node.js compatibility matrix for 1.0.
- Existing generated projects are not modified automatically. No CLI migration
  is required from `0.4.0-beta.6`; projects may adopt the template changes
  individually or regenerate after reviewing local customizations.

## 0.4.0-beta.6

- Run Lighthouse against Astro's production preview server instead of a generic
  static-file server.
- Derive audited URLs from the configured canonical site URL so root and GitHub
  Pages project-path deployments load the same routes and assets as production.
- Add typed URL-generation coverage and document the deployment-aware
  Lighthouse behavior.
- Existing generated projects using a project-path deployment can copy the
  Lighthouse runner, its configuration, and the updated package script without
  regenerating the project.
- Refresh the bundled template lockfile to patched `fast-uri` 3.1.7 after new
  advisories affected the prior transitive version.

## 0.4.0-beta.5

- Make the generated Playwright configuration wait for the deployed project
  path when a site's canonical URL includes one, such as a GitHub Pages project
  site.
- Resolve browser routes, navigation expectations, internal links, canonical
  metadata, feeds, manifests, and not-found checks against the configured
  deployment base.
- Existing generated projects only need this change when they use a project-path
  deployment. They can copy the updated Playwright configuration, test helper,
  and browser specifications without regenerating the project.

## 0.4.0-beta.4

- Correct the bundled article-authoring example so following it passes the
  generated project's Markdownlint rules without duplicating the document title
  as a top-level heading.
- Add a regression test that keeps the documented article example aligned with
  the article layout's title ownership.
- Existing generated projects need no runtime migration. Projects created with
  beta.3 can remove a repeated top-level heading from articles copied from that
  guide, or copy the corrected guide from this release.

## 0.4.0-beta.3

- Add complete generated-project guides for setup, content and CMS workflows,
  themes, accessibility, quality troubleshooting, and GitHub Pages deployment.
- Refresh the bundled project README and maintainer-facing command guidance so
  public claims correspond to automated checks or explicit manual validation.
- Add repository documentation validation for internal links, heading anchors,
  critical commands, spelling, Markdown quality, and resilient external links.
- Existing generated projects remain unchanged; this release affects projects
  created from the new generator version. Users can copy the new guides without
  regenerating their project, and no runtime migration is required.

## 0.4.0-beta.2

- Add the bundled template's quality-gated GitHub Pages deployment, including
  project-path URL handling and custom-domain guidance.
- Harden generated-project automation with a conditional workflow-validation
  aggregate and strict Lighthouse evidence retention.
- Update the bundled template to Astro 7.2.9, DaisyUI 5.7.22, and Oxfmt 0.65.0.
- Update the generator runtime to Commander 15 without changing its documented
  command-line interface or supported Node.js versions.
- Existing generated projects remain unchanged; this release affects projects
  created from the new generator version. No migration is required for generator
  users.

## 0.4.0-beta.1

- Update the bundled default template to
  `@rm-industries/content-model@0.2.0-alpha.0` and its tested
  `@sveltia/cms@0.203.2` integration.
- Existing generated projects remain unchanged; this release affects projects
  created from the new generator version.

## 0.4.0-beta.0

- Add the interactive generator, deterministic materialization, rollback, and
  standalone template verification introduced for the quality beta.

## 0.3.0-alpha.0

- Publish the initial generator alpha with the default template snapshot.

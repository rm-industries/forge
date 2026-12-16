# Maintain and upgrade your site

A generated site is owned source. A newer generator creates new projects; it
never upgrades yours. Do not regenerate over an existing directory to obtain
new features. Commit a working baseline and compare selected template changes
with your own pages, configuration, content and native CI before applying them.

## Dependency updates

Use `npm install` when deliberately changing dependencies, review both the
manifest and consumer-owned lockfile, and commit them together. Use `npm ci`
for subsequent clean installations. Do not delete the lock to bypass errors.
Dependabot updates your dependencies and action pins independently of Forge.
Review release notes, licenses, lifecycle scripts, security findings and changed
output before merging an update.

Keep Astro and Sveltia inside the installed content-model package's tested peer
ranges. A successful installation is not compatibility evidence; do not widen
peer claims locally. Install a compatible published content-model release first.
The four Forge packages have independent versions and migration requirements.
The standalone frontmatter lint package is optional; installing a generator
does not activate it in an existing site.

## Source migrations

Adopt improvements in small reviewed changes. Preserve your content schema,
editor configuration, drafts and deployment settings. Follow the
[browser formatter migration](browser-formatter-adoption.md) for existing CMS
formatting and the [frontmatter adoption fixture](../fixtures/frontmatter-adoption/README.md)
for selective key-ordering integration and rollback limits.

Run `npm run audit` and `npm run quality`, inspect the production preview and
exercise affected CMS saves before authorizing deployment. Preserve a tested
rollback commit; reverting tooling must not discard content or editor drafts.
See [quality and troubleshooting](quality-and-troubleshooting.md) and
[compatibility](support-policy.md) when an update fails.

## Add deployment safeguards

1. Compare your site with the matching starter. Copy `scripts/deployment.ts`
   and merge the changes to `astro.config.ts`, `src/components/seo/SeoHead.astro`,
   `src/pages/robots.txt.ts` and `scripts/validate-build.ts` with their tests.
   In CMS sites, move `src/pages/admin/index.astro` to
   `src/components/admin/index.astro`. Copy `scripts/admin.ts` to register
   the route conditionally. Gate the formatter integration separately with
   the same CMS flag so disabling formatting alone keeps the editor available.
2. In your CI YAML, set `FORGE_INDEXABLE` and `FORGE_CMS` to `"false"` for
   staging pushes alongside `PUBLIC_SITE_URL`. Apply the same values to
   build and validation. Leave both unset for production, local and request
   builds. Run `npm run build` and `npm run validate:build` in both modes.
   Check that staging omits the sitemap, JSON-LD and admin assets and that
   production retains your intended output.
3. For a gate, merge `playwright.smoke.config.ts`, `tests/support/smoke.ts`,
   its tests and `tests/smoke/`. In the protected smoke job, set
   `FORGE_SMOKE_HEADERS` to `CF-Access-Client-Id,CF-Access-Client-Secret`.
   Map `FORGE_SMOKE_SECRET_0` and `FORGE_SMOKE_SECRET_1` in that order to
   uniquely named environment secrets. Avoid matching repository or organization
   secrets because GitHub can use them if an environment secret is missing.
   On GitLab avoid `CI_` names and use the deployment environment with
   `action: verify` and masked, protected, environment-scoped variables.
   Set [the approved origin](deployment.md#production-and-staging) separately.
   In the protected smoke step, map `FORGE_SMOKE_TRUSTED_ORIGIN` to
   `${{ secrets.SMOKE_TRUSTED_ORIGIN }}` on GitHub or `$SMOKE_TRUSTED_ORIGIN`
   on GitLab. Verify that a mismatched override fails before any request.
   Remove smoke artifact uploads and keep secret values out of logs.
4. Follow the [promotion flow](deployment.md#production-and-staging).
   To automate GitHub sync, copy the sync workflow from a separate sample
   project built with your branch names and `syncBranch` enabled on staging.
   Review its permissions and triggers before enabling it.

## Adopt structured data in an existing site

1. Compare the matching starter with your site. Add `schema-dts` (`^2.1.0`) and
   `parse5` (`^8.1.1`) as development dependencies and update your lockfile. Merge the publisher types
   and settings into `src/config/site.ts` and copy `src/lib/structured-data.ts`
   with its tests.
2. For CMS editing, also merge the publisher model and registry entry in
   `src/config/content-models/`, the loader in `src/config/publisher.ts` and
   `src/content/publisher.json`. For configuration alone, follow the minimal
   starter’s head component to avoid loading a collection.
3. Merge the page props and rendering changes in `BaseLayout.astro` and
   `SeoHead.astro`. Replace any hand-written JSON-LD, carrying custom nodes
   into `structuredDataNodes`. Review profile, article, draft and excluded
   routes against the [structured data guide](../templates/default/docs/guides/structured-data.md).
4. Merge the checks in `scripts/validate-build.ts` and associated tests.
   Run `npm run quality` and inspect the home page, a profile and an article
   where available. Confirm the graph contains only public details.

## Move existing public URLs into one map

Create `site-urls.json` beside `astro.config.ts` with one HTTPS address per
deployment. For external hosting use a single `production` key. If no key is
named `production`, put the environment built from `main` first.

```json
{
  "production": "https://www.example.org/blog/",
  "staging": "https://preview.example.org/blog/"
}
```

Copy `scripts/site-url.ts` and `src/lib/public-site.ts` from the current starter.
In Astro configuration import `publicSiteUrl` from `./scripts/site-url` and
replace the old literal and override expression with `const publicSite = publicSiteUrl();`.
Keep `site: publicSite.href`, `base: publicSite.pathname` and existing integrations.

Select `FORGE_DEPLOYMENT` in CI by push branch or review target. Resolve it with
`node scripts/site-url.ts` before building and reuse that URL for environment
links and smoke checks. Remove old address literals and permanent overrides
from YAML, CI variables and instructions. Preserve indexing, CMS and artifact
rules. Set `PUBLIC_SITE_URL=http://localhost:4321/blog/` for a local preview
or select a configured environment with `FORGE_DEPLOYMENT=staging`.
Run `npm run build` and `npm run validate:build` for each selection. Compare
canonical and social links, JSON-LD, feeds and sitemaps with the deployment
link and smoke destination. Configure DNS separately.

### GitHub Actions

In the selection job, set `FORGE_DEPLOYMENT` from `github.base_ref || github.ref_name`.
Map each source branch to its deployment key and use the local default for
unmapped validation branches. For a single GitHub Pages destination with an
empty address, grant that job `pages: read` and read `html_url` with
`gh api "repos/$GITHUB_REPOSITORY/pages" --jq .html_url`. Scope `GH_TOKEN` to
that lookup and pass the result as `FORGE_PAGES_URL` to the resolver. If
lookup fails, set an explicit URL before publishing. Validation alone can
use the local default. Keep Cloudflare and multi-environment URLs explicit.

Capture the resolver output in a Bash step with `url=$(node scripts/site-url.ts)`
and `echo "url=$url" >> "$GITHUB_OUTPUT"`. Expose it as a job output. Set
`PUBLIC_SITE_URL` from that output on checks and artifact builds, including
restricted builds. Forward the same output through direct job dependencies
to deployment `environment.url` and smoke `DEPLOYMENT_URL`. Keep the existing
push and renewal gates. Never run project scripts in the Pages deployment job.

### GitLab deployment URLs

Set `FORGE_DEPLOYMENT` in job rules matching the merge request target or
push branch, including child pipelines. Set it directly on restricted
package jobs. Pass each Pages `path_prefix` as `FORGE_PATH_PREFIX`.
For one unprefixed Pages site, export `FORGE_PAGES_URL="$CI_PAGES_URL"`
before resolution. Require explicit addresses for other targets.

Run these commands before building the validation and deployment artifacts.
Use the same resolution for preview checks.

```sh
PUBLIC_SITE_URL="$(node scripts/site-url.ts)"
export PUBLIC_SITE_URL
printf 'DEPLOYMENT_URL=%s\n' "$PUBLIC_SITE_URL" > deployment.env
```

Include `deployment.env` beside `dist` in the selected artifact. In the deploy
job set `artifacts.reports.dotenv` to the report path relative to the checkout
and `environment.url` to `$DEPLOYMENT_URL`. Let smoke download deploy artifacts
with `needs` and check that `DEPLOYMENT_URL` is set. Remove competing variable
definitions. Keep secrets out of the report and retain protected branch gates.

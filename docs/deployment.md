# Deploy your site

Build your owned project with `npm run build`; publish its `dist/` directory.
Configure the complete production URL in `site-urls.json`, including the
project path. Astro resolves the deployment base for assets,
navigation, canonical metadata and sitemap output. Test with `npm run preview`
and `npm run validate:build` before enabling deployment.

## Select hosting and CI

During creation, `--ci-providers github,gitlab` emits native YAML for both
providers; `--primary-ci` selects the authoritative provider. Consumers own and
edit that YAML after bootstrap. There is no ongoing Forge configuration or
regeneration command. See [generated CI](ci-providers.md) and the
[initializer reference](../packages/create-forge/README.md) for exact flags.

- GitHub Pages: enable Actions as the Pages source and configure the environment
  approval and source-branch restrictions. The [generated Pages guide](../templates/default/docs/github-pages.md)
  covers custom domains, project paths and recovery.
- GitLab Pages: use GitLab 17.9 or later, configure runners and validate the
  generated pipeline with server-side CI Lint. Parallel prefixed deployments
  require the appropriate GitLab plan and a free deployment slot.
- Cloudflare Pages: create a Direct Upload project with its production branch
  matching the configured source branch. Configure the generated provider's
  account/token secrets; never commit secret values. The initializer adds the
  locked Wrangler dependency and documents required names in the generated YAML.

Use `--deployment` with the JSON contract in the initializer reference to choose
an environment, source branch, target and explicit public URL. Multiple
environments require unique names, branches and destinations. Configure custom
domains with the provider before using them. No local command configures shared
hosting permissions or authorizes production deployment.

## Cloudflare readiness

Existing sites can keep their workflows. Compare each deploy and smoke job
with this checklist and update its settings manually. Before pushing a
deployment branch or merging to main, give the hosting team the primary CI,
environment, project name, source branch and public address for each target.

1. Have the team create one [Direct Upload project](https://developers.cloudflare.com/pages/get-started/direct-upload/)
   per environment. Match its production branch to the exact source branch.
   Switching to Git integration requires a new project.
2. Attach any custom domain in Pages and verify DNS and HTTPS before smoke
   checks. Enable any private access gate before publishing.
3. Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` for deployment only.
   Scope Pages Edit to that account. Restrict GitHub environment secrets to
   the source branch through environment deployment rules. On GitLab, protect
   the branch and use masked, protected variables scoped to that environment.
4. For private sites, configure a separate service token and trusted origin
   as described in [Production and staging](#production-and-staging).
5. Confirm setup with the hosting team, then push the branch. Check that CI
   published the expected commit to the intended project and environment.
   Visit the public address, check canonical links including any base path,
   and verify that the smoke job passed.

### Optional organization site migration

To try keeping a placeholder at `ORG.github.io`, publish it from a branch
and verify it at that address **before committing the generated site**.
Switch the [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
to GitHub Actions without adding a Pages publishing workflow. Commit the
generated site and deploy through Cloudflare. Check both the Cloudflare
public address and `ORG.github.io`. The previous placeholder remained visible
in [one observed migration](https://github.com/rm-industries/forge/issues/512),
but GitHub may stop serving it.

## Troubleshoot Cloudflare Pages deployments

Forge publishes static files only. Wrangler runs in a temporary directory with
a copy of the validated `dist/` artifact and a generated upload configuration.
Source Pages Functions and your project's Wrangler configuration stay behind.
For a contact form, deploy an endpoint independently and point the form at it.

For an existing site, compare your deploy job with a fresh project generated
in a separate directory using the same CI provider, environment, project and
branch. Copy the project check and isolated upload steps into your workflow
together. Keep the protected branch rules, environment approvals and validated
artifact download. Run the check before Wrangler and stop on any failure.

- **Missing credentials** — Set `CLOUDFLARE_ACCOUNT_ID` and
  `CLOUDFLARE_API_TOKEN` in the target GitHub environment's secrets or as
  masked, protected GitLab variables scoped to that environment. Verify that
  the deployment branch can access them.
- **Cannot verify the project** — Confirm the account ID and exact project
  name with the owner. Check that the token can read and edit Pages projects
  in that account. A missing project and insufficient access can look alike.
  If the project is absent, have the owner create it using Direct Upload.
- **Source integration** — Select a separate Direct Upload project. Update
  the project name in both the check and upload, including the temporary
  configuration. Review the public URL and domain mapping before retrying.
- **Branch mismatch** — Confirm the target environment before changing its
  Pages production branch to match the deployment branch. If the workflow
  targets the wrong project, correct that mapping instead.

Retry through the authorized deployment workflow and verify the smoke check.

## Production and staging

Use the [two-branch example](../packages/create-forge/README.md#protect-staging)
to publish `dev` to staging and `main` to production. Forge selects the deployment
named `production` first, then the deployment on `main`. Without either match,
every deployment uses the staging defaults. Local and pull or merge request
builds retain production behavior unless you explicitly set build flags.

Only production defaults to `indexable: true` and `cms: true`. Override either
boolean independently on each deployment. With indexing disabled, every HTML
page has `noindex, nofollow`, robots.txt sets `Disallow: /`, and there is no
sitemap, sitemap reference or JSON-LD. With CMS disabled, the default starter
omits the admin route, editor configuration and formatter assets. **Enabling
CMS on staging still writes to the configured CMS branch**, possibly production.

Crawl directives cannot protect private content. Configure an access gate
separately. For Cloudflare Access, authorize a service token and map
`CF-Access-Client-Id` and `CF-Access-Client-Secret` in `smokeHeaders` to
unique secret names. Store values only in GitHub environment secrets. If one
is missing, GitHub can fall back to a repository or organization secret with
the same name. On GitLab, use masked, protected variables scoped to that exact
environment and avoid the `CI_` prefix. Restrict deployments to protected
branches. Point checks at the final HTTPS URL. Protected checks send credentials
only to that origin and suppress traces and screenshots.

For each protected site, store `SMOKE_TRUSTED_ORIGIN` as a GitHub environment
secret or a protected GitLab variable scoped to that environment. Use only the
approved HTTPS scheme, host and optional port. Keep it independent of project
URLs and overrides. Never define a shared fallback. Before moving hosts or
ports, verify ownership and update the setting separately. A path change
needs no new authorization. Public checks need no setting.

Review staging and promote `dev` into `main` with a **merge commit**. Never
squash or rebase between these branches. Merge production fixes back into
staging the same way. With GitHub as primary CI, set `"syncBranch":true` on
staging and allow Actions to create pull requests. On production pushes,
the workflow uses `GITHUB_TOKEN` with `contents: read` and `pull-requests: write`.
It skips staging if it contains the production tip and otherwise opens or
reuses a PR. Resolve conflicts manually. It never force-pushes or merges.
GitLab users must omit this option and open merge requests manually.

See [manual adoption](upgrades.md#add-deployment-safeguards) for existing sites.

## Validate and recover

Deployment follows the applicable source, unit, build, browser/accessibility and
Lighthouse gates. Browser and Lighthouse checks use a production-like build.
If either flag is false, inspect the separate artifact built and validated
with the deployment flags.
Pull requests validate without publishing. Check the deployment environment and
smoke-test result after an authorized source-branch push.

When deployment fails, inspect the first failed check, URL/base configuration,
provider permissions and generated YAML. Fix source failures through review;
retry transient provider failures only after identifying the cause. To roll
back source, review a revert and let the normal pipeline build and deploy it.
Keep content edits separate from deployment or formatter rollback.

A subpath site’s `robots.txt` does not govern the origin’s root crawler policy.
Shared hosting must expose applicable robots directives at the origin root.

## Publish security.txt

Forge can publish an [RFC 9116](https://www.rfc-editor.org/rfc/rfc9116.html)
vulnerability reporting file at `/.well-known/security.txt` on root-hosted HTTPS
sites. Enable it in the interactive setup or pass `--security-txt` and repeat
`--security-contact` in preference order. Use monitored `mailto:`, `tel:`, or
HTTPS contact URIs. A default scaffold leaves publication disabled.

Choose one expiration mode:

- `--security-rolling 6` sets `expiration: { months: 6 }` in
  `src/config/security.ts`. Each static build computes a fresh expiration in
  UTC, using the last day of the destination month when needed. Forge suggests
  six months and accepts 2 to 12 whole calendar months. The two-month minimum
  leaves time for the next monthly renewal.
- `--security-expires 2028-02-29T18:00:00Z` publishes a fixed future RFC 3339
  timestamp. Update it, rebuild, and deploy before it lapses.

The canonical URL defaults to the configured site URL plus
`/.well-known/security.txt`. The generated configuration supports `canonical`,
`preferredLanguages`, `acknowledgments`, `encryption`, `hiring`, and `policy`.
The language and optional URI fields accept lists. Builds reject invalid or
expired settings and subpath deployments.

### Scheduled renewal

When GitHub Actions owns deployment, rolling mode adds a monthly production
build and deployment for GitHub Pages or Cloudflare Pages. An explicit
deployment plan needs an environment named `production`. The implicit GitHub
Pages deployment uses `main`. The production source branch must match the
repository default branch, where GitHub runs scheduled workflows. The weekly
schedule continues to validate the build. See
[GitHub's schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

For GitLab CI, create a monthly project schedule on the protected production
branch. Configure the production deploy and smoke rules to accept that
specific schedule, using a dedicated schedule variable and a rule without
`changes`. If deployment runs in a child pipeline, configure the parent
trigger and forward the schedule variable. See
[GitLab's pipeline schedule setup](https://docs.gitlab.com/ci/pipelines/schedules/).

For external deployment, schedule a monthly rebuild from the protected
production branch and publish the newly built output. Preserve
`dist/.well-known/` in custom deployment pipelines. Forge enables hidden
output in its generated GitHub Pages archive when the file is enabled.

You own the generated workflow and hosting configuration. Keep the contacts
monitored, check that renewal runs publish successfully, and verify that the
public HTTPS endpoint returns the current file as UTF-8 plain text.

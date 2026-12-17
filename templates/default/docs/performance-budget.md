# Lighthouse performance budget

Lighthouse CI protects the generated site's public-page baseline. Run
`npm run lighthouse:ci` after changes that can affect rendering, assets,
metadata, or client behavior. The command builds the production site, collects
three reports per route from Astro's preview server, and evaluates the median
result. The typed runner derives Astro's optional deployment base from
`astro.config.ts`, ensuring project-path assets and routes are measured at
their production-relative locations.

## Enforced routes

- `/` represents the landing-page layout and card content.
- `/articles/` represents a content collection and repeated cards.
- `/articles/designing-a-calm-starting-point/` represents rendered Markdown,
  typography, tags, and article pagination.

The about and custom 404 pages reuse the same public layout with smaller or
equivalent resource profiles and remain covered by browser and accessibility
tests. The `/admin/` route is intentionally excluded: it loads the pinned
third-party Sveltia editor application and is not representative of public
visitor performance. Reassess that editor separately before deploying it for a
specific team.

## Category thresholds

| Category       | Minimum |
| -------------- | ------: |
| Performance    |      90 |
| Accessibility  |     100 |
| Best practices |      95 |
| SEO            |      95 |

Accessibility remains at 100 because FGE-063 separately enforces serious and
critical axe findings. The other thresholds allow ordinary Lighthouse runtime
variance while still failing a meaningful regression.

## Transfer budgets

| Resource | Maximum bytes | Rationale                                                           |
| -------- | ------------: | ------------------------------------------------------------------- |
| Script   |             0 | The public template ships no client JavaScript.                     |
| Total    |       125,000 | Approximately 24% headroom above the measured 100,675-byte maximum. |

The 2026-08-30 baseline used Lighthouse 12.6.1 and three local Chromium runs per
route. Every run scored 99 performance and 100 for accessibility, best
practices, and SEO. Script transfer was zero bytes. Total transfer was stable at
100,675 bytes for home, 100,447 bytes for the listing, and 100,498 bytes for the
article detail.

The total budget leaves room for minor generated-content and toolchain variance
without allowing an unreviewed asset or client bundle. Do not raise a threshold
or exclude a route merely to make CI pass. If a product requirement deliberately
changes the budget, record the new three-run measurements, explain the user
benefit and cost, and review the change in its pull request.

## Checking for unused daisyUI styles

Tailwind scans source files as plain text. Words in attributes such as
`role="list"` and `loading="lazy"` can trigger daisyUI's `.list` and `.loading`
styles even when no element uses those classes. Keep the attributes.

1. Run `npm run lighthouse:ci` and save the reports. Inspect the built CSS in
   `dist/_astro/` for those selectors. Check all routes and interactive states
   for actual use, including loading indicators that appear only briefly.
2. If both components are unused, add `exclude: list, loading;` inside the
   existing `@plugin 'daisyui'` block in [global.css](../src/styles/global.css).
   The [daisyUI exclusion list](https://daisyui.com/docs/config/#exclude)
   applies site-wide. Remove a component from the list before using it.
3. Rerun `npm run lighthouse:ci` under the same conditions. Confirm the selectors
   are gone and compare median stylesheet and total transfer bytes per route
   using the reports described below. Run `npm run test:e2e` and check the
   affected pages visually before keeping the change.

## Revising a budget for a widget

The starter limits are initial baselines. In a new or existing site, start
with your committed limits and edit your own files. No regeneration, Cloudflare
account, live widget or extra CLI flags are needed for this example.

1. Before changing the site, run `npm run lighthouse:ci` from the project root.
   Save `.lighthouseci/` elsewhere before the next run. In each JSON report,
   find the script and total rows in `audits["resource-summary"].details.items`.
   Record the median `transferSize` in bytes for each row across the three runs
   per route. Confirm the reports include the page that will load the widget.
   If needed, add its path to the sample in `scripts/run-lighthouse.ts` for
   both builds.
2. Repeat `npm run lighthouse:ci` with only the feature changed, using the same
   content, browser, machine and network conditions. Inspect the reports even
   if assertions fail. Check that the widget actually loaded during the audit.
   Measure interaction-only requests separately in the browser network panel.
3. Suppose a Turnstile check on a contact form could reduce spam. Illustrative
   medians rise from 0 to 30,000 script bytes and from 100,000 to 136,000 total
   bytes. The extra 36,000 bytes already include the script. Weigh the benefit
   against slower loads and reliance on a third party. Try loading it only on
   the form page before accepting the cost.
4. If the team accepts those measurements, edit `ci.assert.assertions` in
   [the Lighthouse configuration](../.lighthouserc.json). For example, set
   `maxNumericValue` for `resource-summary:script:size` to `32000` and
   `resource-summary:total:size` to `140000` for modest variation. Keep any
   limit that still fits. These limits apply to every sampled route, so review
   unrelated pages for new scripts too.
5. Run `npm run lighthouse:ci` again. Confirm all assertions pass and compare
   each route with the saved reports. Record the measurements, rationale and
   approved limits in this guide and the pull request.

## Dependency note

The template uses `@lhci/cli` `^0.16.1`. Version 0.16.1 pins Lighthouse 13.6.0. Forge keeps that upstream-tested
dependency graph instead of overriding Lighthouse or its transitive
dependencies independently. Upgrade the top-level Lighthouse CI package when a
release supports a newer Lighthouse runtime, then repeat the three-run
collection and assertion compatibility checks.

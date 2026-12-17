// Checks shared by the preset modules that scripts/test-generated-themes.ts runs against generated sites.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

import type { ThemeSiteContext } from '../test-generated-themes.ts';

/** Replaces exactly one occurrence, failing when the generated file no longer has the documented text. */
export const editFile = (path: string, edits: Array<[string | RegExp, string]>) => {
  let source = readFileSync(path, 'utf8');
  for (const [fragment, replacement] of edits) {
    const updated = source.replace(fragment, () => replacement);
    assert.notEqual(updated, source, `${path} has no ${fragment}`);
    source = updated;
  }
  writeFileSync(path, source);
};

/** After documented edits, the site's static checks, unit tests, build and shipped browser specs pass again. */
export const expectSiteChecks = (site: string, label: string, { expectPass, siteScript }: ThemeSiteContext) => {
  expectPass(siteScript(site, 'quality:static'), `${label} quality:static`);
  expectPass(siteScript(site, 'test:coverage'), `${label} test:coverage`);
  expectPass(siteScript(site, 'build'), `${label} build`);
  expectPass(
    siteScript(site, 'test:e2e:prebuilt', ['--project=chromium', 'tests/theme.spec.ts', 'tests/accessibility.spec.ts']),
    `${label} theme and accessibility specs`,
  );
};

// Catppuccin-preset checks for scripts/test-generated-themes.ts, run after a generated site's own specs pass.
import assert from 'node:assert/strict';
import { copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { catppuccinThemeFile, fixedFlavor } from '../../src/theme-setup/catppuccin-flavors.ts';
import { otherScheme } from '../../src/theme-setup/shared-docs.ts';
import type { FixedColorScheme } from '../../src/theme-setup/shared.ts';
import type { ThemeSiteContext } from '../test-generated-themes.ts';
import { editFile, expectSiteChecks } from './shared.ts';

/**
 * Follows the generated light-only or dark-only guide's steps to follow the operating system again: copy the
 * kept flavor's theme file for the other flavor, register it, and list it in the settings (Latte first). No Forge
 * rerun; the site's own checks then expect Latte and Mocha under the matching preferences.
 */
export const verifyCatppuccinSchemeAddition =
  (colorScheme: FixedColorScheme) => (site: string, context: ThemeSiteContext) => {
    expectSiteChecks(site, `Catppuccin ${colorScheme}-only`, context);
    const [kept, added] = [fixedFlavor[colorScheme], fixedFlavor[otherScheme[colorScheme]]];
    const [keptFile, addedFile] = [catppuccinThemeFile(kept), catppuccinThemeFile(added)];
    const registration = `@plugin '../themes/catppuccinTheme.${added}.ts';`;
    const guide = readFileSync(join(site, 'docs/guides/themes-and-accessibility.md'), 'utf8');
    for (const step of [
      `copy \`${keptFile}\` to\n   \`${addedFile}\` and change \`'${kept}'\` to \`'${added}'\` in it;`,
      `add \`${registration}\` to \`src/styles/global.css\`;`,
      colorScheme === 'light'
        ? "add `catppuccinTheme('mocha')` as the second\n   `siteThemes` entry"
        : "add `catppuccinTheme('latte')` as the first\n   `siteThemes` entry, before Mocha,",
      `and add \`'${added}'\` to \`selectableThemes\`; and\n4. run \`npm run format:fix\`.`,
    ])
      assert(guide.includes(step), `the generated guide no longer documents ${step}`);

    // 1. Copy the theme file and switch it to the added flavor.
    copyFileSync(join(site, keptFile), join(site, addedFile));
    editFile(join(site, addedFile), [[new RegExp(`'${kept}'`, 'gu'), `'${added}'`]]);
    // 2. Register it after the kept flavor.
    const keptRegistration = `@plugin '../themes/catppuccinTheme.${kept}.ts';`;
    editFile(join(site, 'src/styles/global.css'), [[keptRegistration, `${keptRegistration}\n${registration}`]]);
    // 3. List it in the settings: Latte first, Mocha second; registrations and selectableThemes share one order.
    editFile(join(site, 'src/themes/site-theme.ts'), [
      [`= [catppuccinTheme('${kept}')];`, "= [catppuccinTheme('latte'), catppuccinTheme('mocha')];"],
      [
        `selectableThemes: readonly string[] = ['${kept}'];`,
        `selectableThemes: readonly string[] = ['${kept}', '${added}'];`,
      ],
    ]);

    // 4. Format the edited settings.
    context.expectPass(context.siteScript(site, 'format:fix'), 'added flavor format:fix');
    expectSiteChecks(site, `Catppuccin ${colorScheme}-only with an added scheme`, context);
    const built = readFileSync(join(site, 'dist/index.html'), 'utf8');
    assert.match(built, /<meta name="color-scheme" content="light dark">/u);
  };

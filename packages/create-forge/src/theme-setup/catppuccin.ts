import { catppuccinDocs } from './catppuccin-docs.ts';
import { catppuccinFlavors, catppuccinThemeFile, fixedFlavor } from './catppuccin-flavors.ts';
import { editProjectFile, type FixedColorScheme, tailorDocs, type ThemePreset } from './shared.ts';

const removedFlavors = (colorScheme: FixedColorScheme) =>
  catppuccinFlavors.filter((flavor) => flavor !== fixedFlavor[colorScheme]);

/** The packaged starters ship the Catppuccin system setup; fixed schemes keep one flavor. */
export const catppuccinPreset: ThemePreset = {
  exclusions: (colorScheme) => (colorScheme === 'system' ? [] : removedFlavors(colorScheme).map(catppuccinThemeFile)),
  apply: async (projectRoot, colorScheme) => {
    if (colorScheme === 'system') return;
    const kept = fixedFlavor[colorScheme];
    await editProjectFile(
      projectRoot,
      'src/styles/global.css',
      removedFlavors(colorScheme).map((flavor) => [`@plugin '../themes/catppuccinTheme.${flavor}.ts';\n`]),
    );
    await editProjectFile(projectRoot, 'src/themes/site-theme.ts', [
      // Matches the starter's Oxfmt output, which fits one entry on a line.
      ["= [\n  catppuccinTheme('latte'),\n  catppuccinTheme('mocha'),\n];", `= [catppuccinTheme('${kept}')];`],
      [
        `export const selectableThemes: readonly string[] = ['latte', 'frappe', 'macchiato', 'mocha'];`,
        `export const selectableThemes: readonly string[] = ['${kept}'];`,
      ],
    ]);
    await editProjectFile(projectRoot, 'cspell.config.ts', [["    'Macchiato',\n"]]);
    await tailorDocs(projectRoot, colorScheme, catppuccinDocs(colorScheme));
  },
};

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { GeneratorOptions } from '../options';
import { catppuccinDocs } from './catppuccin-docs.ts';
import { schemeDocs } from './shared-docs.ts';

export type ThemeName = NonNullable<GeneratorOptions['theme']>;
export type ColorScheme = NonNullable<GeneratorOptions['colorScheme']>;
/** A light-only or dark-only setup, and the color scheme of one palette. */
export type FixedColorScheme = Exclude<ColorScheme, 'system'>;
export type ThemeSetup = { theme: ThemeName; colorScheme: ColorScheme };

/** The shape of each `siteThemes` entry in a generated project's src/themes/site-theme.ts. */
export type SiteTheme = { name: string; colorScheme: FixedColorScheme; browserColor: string };

/** One palette preset's generation-time transform of a copied starter (default or minimal). */
export type ThemePreset = {
  /** Project-relative paths (forward slashes) to leave out of the copy. */
  exclusions: (colorScheme: ColorScheme) => string[];
  /** Edits the copied project before package metadata is customized or dependencies are resolved. */
  apply: (projectRoot: string, colorScheme: ColorScheme) => Promise<void>;
};

/**
 * Theme text a preset writes into a generated project. Each field is a whole region of a shipped file:
 * - guide: docs/guides/themes-and-accessibility.md from `## Choose a theme` up to `## Check theme changes`;
 * - readme: README.md from `## Styling and themes` up to `### Fonts` (default starter only);
 * - layoutNote: the theme paragraph in README.md `## Layout primitives` (default starter only);
 * - agents: the theme sentence in AGENTS.md;
 * - checklist: the theme clause of the contrast item in docs/accessibility-checklist.md.
 * The packaged starters contain the Catppuccin system text, which other setups replace region by region.
 */
export type ThemeDocs = { guide: string; readme: string; layoutNote: string; agents: string; checklist: string };

/**
 * Replaces each fragment in order (an omitted replacement deletes it) and fails loudly, without writing,
 * when a fragment no longer matches, so a template wording change cannot leak the wrong preset's text.
 */
export const editProjectFile = async (
  projectRoot: string,
  path: string,
  edits: Array<[fragment: string | RegExp, replacement?: string]>,
) => {
  const file = join(projectRoot, path);
  let source = await readFile(file, 'utf8');
  for (const [fragment, replacement = ''] of edits) {
    // String fragments insert the replacement literally; regular expressions may use `$n` groups.
    const updated =
      typeof fragment === 'string'
        ? source.replace(fragment, () => replacement)
        : source.replace(fragment, replacement);
    if (updated === source) throw new Error(`Theme setup cannot customize ${path}: ${fragment}`);
    source = updated;
  }
  await writeFile(file, source);
};

/**
 * Replaces each packaged Catppuccin system doc region with the preset's text for the selected setup, and in
 * light-only and dark-only setups the preset-independent lines that name both color schemes.
 */
export const tailorDocs = async (projectRoot: string, colorScheme: ColorScheme, docs: ThemeDocs) => {
  const system = catppuccinDocs('system');
  const [systemSchemes, schemes] = [schemeDocs('system'), schemeDocs(colorScheme)];
  const fixed = colorScheme !== 'system';
  await editProjectFile(projectRoot, 'docs/guides/themes-and-accessibility.md', [
    [system.guide, docs.guide],
    ...(fixed ? [[systemSchemes.reviewStep, schemes.reviewStep] as [string, string]] : []),
  ]);
  await editProjectFile(projectRoot, 'AGENTS.md', [[system.agents, docs.agents]]);
  await editProjectFile(projectRoot, 'docs/accessibility-checklist.md', [
    [system.checklist, docs.checklist],
    ...(fixed ? [[systemSchemes.focusIndicator, schemes.focusIndicator] as [string, string]] : []),
  ]);
  // The minimal starter's README links to the guide instead of describing themes.
  if ((await readFile(join(projectRoot, 'README.md'), 'utf8')).includes('\n## Styling and themes\n')) {
    await editProjectFile(projectRoot, 'README.md', [
      [system.readme, docs.readme],
      [system.layoutNote, docs.layoutNote],
      ...(fixed ? [[systemSchemes.browserTests, schemes.browserTests] as [string, string]] : []),
    ]);
  }
};

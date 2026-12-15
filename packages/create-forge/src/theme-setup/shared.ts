import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { GeneratorOptions } from '../options';

export type ThemeName = NonNullable<GeneratorOptions['theme']>;
export type ColorScheme = NonNullable<GeneratorOptions['colorScheme']>;
export type ThemeSetup = { theme: ThemeName; colorScheme: ColorScheme };

/** One palette preset's generation-time transform of a copied starter (default or minimal). */
export type ThemePreset = {
  /** Project-relative paths (forward slashes) to leave out of the copy; throws for unsupported schemes. */
  exclusions: (colorScheme: ColorScheme) => string[];
  /** Edits the copied project before package metadata is customized or dependencies are resolved. */
  apply: (projectRoot: string, colorScheme: ColorScheme) => Promise<void>;
};

export class UnsupportedThemeSetupError extends Error {
  constructor(setup: ThemeSetup) {
    super(`The ${setup.theme} theme with the ${setup.colorScheme} color scheme is not yet supported.`);
  }
}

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

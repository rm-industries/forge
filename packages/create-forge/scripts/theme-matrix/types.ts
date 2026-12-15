import type { SiteTheme } from '../../src/theme-setup/shared.ts';

/** One generated theme setup, verified for both starters by ../theme-matrix.ts. */
export type ThemeMatrixEntry = {
  /** Unique fixture name, such as `catppuccin-system`. */
  name: string;
  /** Generator flags under test (omitted flags exercise the documented defaults). */
  args: string[];
  /** Expected `siteThemes`, in order: the default palette first, then the OS dark preference in system mode. */
  themes: SiteTheme[];
  /** Exact set of `[data-theme=…]` selectors in the built CSS. */
  dataThemes: string[];
  /** Project-relative files and package dependencies the setup must not ship. */
  absentFiles?: string[];
  absentDependencies?: string[];
  /** Phrases each project-relative Markdown file must contain once tailored to the setup. */
  docPhrases?: Record<string, string[]>;
  /** Text that no shipped file (outside node_modules and build output) may match. */
  forbidden?: RegExp;
};

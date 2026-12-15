// cspell:ignore frapp
import type { FixedColorScheme } from './shared.ts';

/** The Catppuccin flavors the packaged starters register, in src/styles/global.css order. */
export const catppuccinFlavors = ['latte', 'frappe', 'macchiato', 'mocha'] as const;
export type CatppuccinFlavor = (typeof catppuccinFlavors)[number];

/** The flavor a light-only or dark-only Catppuccin site keeps. */
export const fixedFlavor = { light: 'latte', dark: 'mocha' } as const satisfies Record<
  FixedColorScheme,
  CatppuccinFlavor
>;

/** Project-relative path of a flavor's daisyUI theme plugin. */
export const catppuccinThemeFile = (flavor: string) => `src/themes/catppuccinTheme.${flavor}.ts`;

/** Any Catppuccin name (in a path or file text) that a custom-palette project must not contain. */
export const catppuccinRemnant = /catppuccin|latte|mocha|frapp|macchiato/iu;

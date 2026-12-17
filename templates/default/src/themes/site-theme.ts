import { flavors } from '@catppuccin/palette';
import type { FlavorName } from '@catppuccin/palette';

/** A palette the site supports, with the browser metadata that must match it. */
export type SiteTheme = { name: string; colorScheme: 'light' | 'dark'; browserColor: string };

/** A Catppuccin flavor's scheme and browser color, from its palette. */
export const catppuccinTheme = (name: FlavorName): SiteTheme => ({
  name,
  colorScheme: flavors[name].dark ? 'dark' : 'light',
  browserColor: flavors[name].colors.base.hex,
});

/** First = default palette; second (only when following the OS) = the dark preference. */
export const siteThemes: readonly [SiteTheme] | readonly [SiteTheme, SiteTheme] = [
  catppuccinTheme('latte'),
  catppuccinTheme('mocha'),
];

/** Every registered data-theme value, in src/styles/global.css order. */
export const selectableThemes: readonly string[] = ['latte', 'frappe', 'macchiato', 'mocha'];

/** The web app manifest uses the last supported theme (the dark preference when following the OS). */
export const manifestColor = siteThemes.at(-1)!.browserColor;

export const getCatppuccinDaisyOptions = (name: FlavorName) => ({
  default: name === siteThemes[0].name,
  prefersdark: name === siteThemes.at(1)?.name,
});

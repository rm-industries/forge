/** A palette the site supports, with the browser metadata that must match it. */
export type SiteTheme = { name: string; colorScheme: 'light' | 'dark'; browserColor: string };

/**
 * First = default palette; second (only when following the OS) = the dark preference.
 * Each name is a theme block in src/styles/themes.css, and browserColor is the hex equivalent
 * of that block's --color-base-100. src/themes/site-theme.test.ts reports any mismatch.
 */
export const siteThemes: readonly [SiteTheme] | readonly [SiteTheme, SiteTheme] = [
  { name: 'neutral-light', colorScheme: 'light', browserColor: '#f9fafb' },
  { name: 'neutral-dark', colorScheme: 'dark', browserColor: '#16181c' },
];

/** Every registered data-theme value, in src/styles/themes.css order. */
export const selectableThemes: readonly string[] = siteThemes.map((theme) => theme.name);

/** The web app manifest uses the last supported theme (the dark preference when following the OS). */
export const manifestColor = siteThemes.at(-1)!.browserColor;

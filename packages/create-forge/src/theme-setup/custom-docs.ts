import type { ThemeDocs } from './catppuccin-docs.ts';
import type { ColorScheme } from './shared.ts';

const systemGuide = `## Choose a theme

The site follows the operating-system color preference: \`neutral-light\` is the
default palette and \`neutral-dark\` is used when the visitor prefers a dark color
scheme. Both palettes are native daisyUI theme blocks in \`src/styles/themes.css\`,
which \`src/styles/global.css\` imports. The switch happens in CSS, so it needs no
client-side JavaScript and follows preference changes immediately.

\`src/themes/site-theme.ts\` lists the supported palettes in \`siteThemes\`: the
default palette first and the dark preference second. Each entry's \`browserColor\`
sets the browser theme color in \`src/components/theme/ThemeHead.astro\` and the
web app manifest, and its \`colorScheme\` sets the \`color-scheme\` metadata so
native controls match the palette.

The registered \`data-theme\` values are \`neutral-light\` and \`neutral-dark\`. If a
project adds a theme control, apply one of those values to the document element,
persist only a validated value, and retain an operating-system fallback. Test the
control with JavaScript disabled so content and navigation remain usable.

## Change colors or add a theme

To replace a palette, design it with the
[daisyUI theme generator](https://daisyui.com/theme-generator/), copy its CSS,
and paste it over the matching \`@plugin "daisyui/theme"\` block in
\`src/styles/themes.css\`. Then:

1. restore the block's \`name\`, \`default\`, \`prefersdark\`, and \`color-scheme\`
   lines: \`neutral-light\` keeps \`default: true\` and \`neutral-dark\` keeps
   \`prefersdark: true\`. To rename a palette, rename its \`siteThemes\` entry too,
   and avoid daisyUI's built-in names such as \`light\` and \`dark\`, whose colors
   daisyUI merges into yours;
2. set the palette's \`browserColor\` in \`src/themes/site-theme.ts\` to the hex
   equivalent of its \`--color-base-100\`, because browsers do not reliably accept
   \`oklch()\` colors in \`theme-color\` metadata; and
3. run \`npm run format:fix\`.

New colors need no other TypeScript change. When \`src/themes/site-theme.ts\` and
\`src/styles/themes.css\` disagree, \`npm run test:unit\` names the value to update.

Every palette must keep \`--color-base-content\` at a contrast ratio of at least
4.5:1 against \`--color-base-100\`, \`--color-base-200\`, and \`--color-base-300\`,
and each \`*-content\` color at least 4.5:1 against its color. Keep
\`--color-primary\` at least 3:1 against \`--color-base-100\`, because it draws the
keyboard focus outline. \`npm run test:a11y\` checks rendered contrast under both
operating-system preferences.

Prefer DaisyUI component classes in templates. Use Tailwind utilities only for
layout or behavior that DaisyUI does not provide, and keep ordinary CSS in
\`src/styles/global.css\` or \`src/styles/print.css\`. Do not add component-local CSS
for patterns that belong to a shared primitive.

`;

const systemReadme = `## Styling and themes

The template uses Tailwind CSS v4 through its Vite plugin, DaisyUI, and the
Tailwind typography plugin. Two neutral palettes follow the operating-system
color preference: \`neutral-light\` is the default and \`neutral-dark\` is selected
automatically for dark color-scheme preferences. Both are native daisyUI theme
blocks in \`src/styles/themes.css\`, which you can replace with CSS from the
[daisyUI theme generator](https://daisyui.com/theme-generator/).

Global styles live in \`src/styles/global.css\`; print-safe rules live in
\`src/styles/print.css\`; and the browser colors for each palette live in
\`src/themes/site-theme.ts\`. The automatic theme behavior requires no
client-side JavaScript. The
[themes guide](docs/guides/themes-and-accessibility.md#change-colors-or-add-a-theme)
explains how to replace a palette.

`;

const systemLayoutNote = `The template follows the operating-system light or dark preference and does not
include a theme control. This keeps the experience functional without client-side
JavaScript; a future control can select either documented \`data-theme\` value if
a project chooses to persist a visitor preference.
`;

/** Custom palette text for the regions described by {@link ThemeDocs}; only the system scheme is supported yet. */
export const customDocs = (_colorScheme: ColorScheme): ThemeDocs => ({
  guide: systemGuide,
  readme: systemReadme,
  layoutNote: systemLayoutNote,
  agents:
    'Keep colors in the daisyUI palettes in [src/styles/themes.css](src/styles/themes.css),\nand check UI changes in both light and dark modes.',
  checklist: 'in both the light and dark palettes.',
});

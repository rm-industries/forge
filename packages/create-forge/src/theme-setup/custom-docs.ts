import type { ColorScheme } from './shared.ts';

/** Project guidance for the custom palettes, shared by both starters. */
export type CustomThemeDocs = {
  /** Replaces the opening clause of the theme guide's introduction. */
  guideIntro: string;
  /** Replaces the theme guide's "Choose a theme" and "Change colors or add a theme" sections. */
  guide: string;
  /** Replaces the default starter README's "Styling and themes" introduction (before "### Fonts"). */
  readme: string;
  /** Replaces the agent instructions' theme sentence (both starters). */
  agents: string;
  /** Replaces the manual checklist's palette phrase. */
  checklist: string;
  /** Replaces the default starter homepage card's theme phrase. */
  homepage: string;
};

/** Custom palettes currently support only the system scheme; fixed schemes are rejected before generation. */
export const customThemeDocs = (_colorScheme: ColorScheme): CustomThemeDocs => ({
  guideIntro: 'Forge starts with two neutral daisyUI palettes,',
  guide: `## Choose a theme

The site follows the operating-system color preference: \`neutral-light\` is the
default palette and \`neutral-dark\` is used when the visitor prefers a dark color
scheme. Both palettes are native daisyUI theme blocks in \`src/styles/themes.css\`,
which \`src/styles/global.css\` imports. Switching happens in CSS, so it needs no
client-side JavaScript and follows a preference change without reloading.

Browser metadata comes from \`siteThemes\` in \`src/themes/site-theme.ts\`:
\`src/components/theme/ThemeHead.astro\` renders a \`theme-color\` per palette and a
\`color-scheme\` declaration, and the web app manifest uses the last palette's
\`browserColor\`.

The site has no theme control. An explicit \`data-theme\` value (\`neutral-light\`
or \`neutral-dark\`) on the document element overrides the operating-system
preference. If a project adds a control, persist only a validated value, retain
the operating-system fallback, and test it with JavaScript disabled.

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

No TypeScript change is needed for new colors. When \`src/themes/site-theme.ts\`
and \`src/styles/themes.css\` disagree, \`npm run test:unit\` names the value to
update.

Prefer DaisyUI component classes in templates. Use Tailwind utilities only for
layout or behavior that DaisyUI does not provide, and keep ordinary CSS in
\`src/styles/global.css\` or \`src/styles/print.css\`. Do not add component-local CSS
for patterns that belong to a shared primitive.

Every palette must keep \`--color-base-content\` at a contrast ratio of at least
4.5:1 against \`--color-base-100\`, \`--color-base-200\`, and \`--color-base-300\`,
and each \`*-content\` color at least 4.5:1 against its color. Keep
\`--color-primary\` at least 3:1 against \`--color-base-100\`, because it draws the
keyboard focus outline. After changing a palette, inspect text, links, controls,
and focus indicators under both operating-system color preferences. Then run:

\`\`\`sh
npm run lint:css
npm run test:unit
npm run test:a11y
npm run test:e2e
npm run lighthouse:ci
\`\`\`

`,
  readme: `The template uses Tailwind CSS v4 through its Vite plugin, DaisyUI, and the
Tailwind typography plugin. Two neutral palettes follow the operating-system
color preference: \`neutral-light\` is the default and \`neutral-dark\` is selected
automatically for dark color-scheme preferences. Both are native daisyUI theme
blocks in \`src/styles/themes.css\`. Replace either with CSS from the
[daisyUI theme generator](https://daisyui.com/theme-generator/) as described in
the [themes and accessibility guide](docs/guides/themes-and-accessibility.md#change-colors-or-add-a-theme).

Global styles live in \`src/styles/global.css\`; print-safe rules live in
\`src/styles/print.css\`; and the browser colors for each palette live in
\`src/themes/site-theme.ts\`. The automatic theme behavior requires no
client-side JavaScript.
`,
  agents: `Keep colors in the daisyUI palettes in
[src/styles/themes.css](src/styles/themes.css), and check changes in light and
dark modes`,
  checklist: 'in both the light and dark palettes.',
  homepage: 'Start with editable light and dark palettes,',
});

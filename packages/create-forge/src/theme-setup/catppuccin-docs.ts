import type { ColorScheme } from './shared.ts';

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

const flavorNames = { light: 'Latte', dark: 'Mocha' } as const;

const settingsParagraph = (
  plural: boolean,
) => `\`src/themes/site-theme.ts\` lists the supported ${plural ? 'themes' : 'theme'} in \`siteThemes\`${
  plural ? ': the\ndefault theme first and the dark preference second' : ''
}. Each entry's \`browserColor\`
sets the browser theme color in \`src/components/theme/ThemeHead.astro\` and the
web app manifest, and its \`colorScheme\` sets the \`color-scheme\` metadata so
native controls match the palette.
`;

const sharedStyling = `Prefer DaisyUI component classes in templates. Use Tailwind utilities only for
layout or behavior that DaisyUI does not provide, and keep ordinary CSS in
\`src/styles/global.css\` or \`src/styles/print.css\`. Do not add component-local CSS
for patterns that belong to a shared primitive.
`;

const changeIntro = `Keep theme values in \`src/themes/\` instead of scattering colors through Astro
components. Each Catppuccin flavor has a \`src/themes/catppuccinTheme.<flavor>.ts\`
file, registered by an \`@plugin\` line in \`src/styles/global.css\`, and every
registered flavor is listed in \`selectableThemes\`. \`src/themes/site-theme.test.ts\`
checks that the settings, the registrations, and the browser colors agree.
`;

const systemGuide = `## Choose a theme

The site follows the operating-system color preference: Latte is the default
light theme and Mocha is the dark theme. The switch happens in CSS, so it needs
no client-side JavaScript and follows preference changes immediately.

${settingsParagraph(true)}
The registered \`data-theme\` values are \`latte\`, \`frappe\`, \`macchiato\`, and
\`mocha\`. If a project adds a theme control, apply one of those values to the
document element, persist only a validated value, and retain an operating-system
fallback. Test the control with JavaScript disabled so content and navigation
remain usable.

## Change colors or add a theme

${changeIntro}
To support only the light color scheme, make \`catppuccinTheme('latte')\` the
only \`siteThemes\` entry, then delete the other flavors' theme files, their
\`@plugin\` lines, and their \`selectableThemes\` values. For dark only, keep
\`catppuccinTheme('mocha')\` instead and remove the others. The browser theme
color, manifest, and \`color-scheme\` metadata follow \`siteThemes\`.

${sharedStyling}
`;

const fixedGuide = (colorScheme: 'light' | 'dark') => {
  const kept = colorScheme === 'light' ? 'latte' : 'mocha';
  const added = colorScheme === 'light' ? 'mocha' : 'latte';
  const name = flavorNames[colorScheme];
  const steps =
    colorScheme === 'light'
      ? "add `catppuccinTheme('mocha')` as the second\n   `siteThemes` entry"
      : "add `catppuccinTheme('latte')` as the first\n   `siteThemes` entry, before Mocha,";
  return `## Choose a theme

The site is ${colorScheme}-only: it uses the Catppuccin ${name} theme in every operating-system color
preference and does not follow a ${colorScheme === 'light' ? 'dark' : 'light'} preference. Its \`color-scheme\`
metadata keeps native controls ${colorScheme} as well.

${settingsParagraph(false)}
The registered \`data-theme\` value is \`${kept}\`.

## Change colors or add a theme

${changeIntro}
To follow the operating-system preference instead, register a ${colorScheme === 'light' ? 'dark' : 'light'} flavor:

1. copy \`src/themes/catppuccinTheme.${kept}.ts\` to
   \`src/themes/catppuccinTheme.${added}.ts\` and change \`'${kept}'\` to \`'${added}'\` in it;
2. add \`@plugin '../themes/catppuccinTheme.${added}.ts';\` to \`src/styles/global.css\`; and
3. in \`src/themes/site-theme.ts\`, ${steps} and add \`'${added}'\` to \`selectableThemes\`.

Latte must be the first entry and Mocha the second. The browser theme color,
manifest, and \`color-scheme\` metadata follow \`siteThemes\`.

${sharedStyling}
`;
};

const systemReadme = `## Styling and themes

The template uses Tailwind CSS v4 through its Vite plugin, DaisyUI, and the
Tailwind typography plugin. Catppuccin Latte is the default light theme and
Mocha is selected automatically for dark color-scheme preferences. All four
Catppuccin flavors are available by setting \`data-theme\` on the document:

- \`data-theme="latte"\`
- \`data-theme="frappe"\`
- \`data-theme="macchiato"\`
- \`data-theme="mocha"\`

Global styles live in \`src/styles/global.css\`; print-safe rules live in
\`src/styles/print.css\`; and theme configuration lives in \`src/themes/\`. The
default automatic theme behavior requires no client-side JavaScript. The
[themes guide](docs/guides/themes-and-accessibility.md#change-colors-or-add-a-theme)
explains how to change the supported color schemes.

`;

const fixedReadme = (colorScheme: 'light' | 'dark') => `## Styling and themes

The template uses Tailwind CSS v4 through its Vite plugin, DaisyUI, and the
Tailwind typography plugin. The site is ${colorScheme}-only: it uses Catppuccin
${flavorNames[colorScheme]} (\`data-theme="${colorScheme === 'light' ? 'latte' : 'mocha'}"\`) in every operating-system color preference.

Global styles live in \`src/styles/global.css\`; print-safe rules live in
\`src/styles/print.css\`; and theme configuration lives in \`src/themes/\`. The
fixed theme requires no client-side JavaScript. The
[themes guide](docs/guides/themes-and-accessibility.md#change-colors-or-add-a-theme)
explains how to follow the operating-system preference instead.

`;

const systemLayoutNote = `The template follows the operating-system light or dark preference and does not
include a theme control. This keeps the default experience functional without
client-side JavaScript; a future control can select any documented \`data-theme\`
value if a project chooses to persist a visitor preference.
`;

const fixedLayoutNote = (
  colorScheme: 'light' | 'dark',
) => `The template uses one ${colorScheme} theme in every operating-system preference and
does not include a theme control, so the experience needs no client-side JavaScript.
`;

export const catppuccinDocs = (colorScheme: ColorScheme): ThemeDocs =>
  colorScheme === 'system'
    ? {
        guide: systemGuide,
        readme: systemReadme,
        layoutNote: systemLayoutNote,
        agents: 'Follow the Catppuccin themes and check UI changes in both light (Latte) and dark (Mocha) modes.',
        checklist: 'in the default Latte and Mocha themes.',
      }
    : {
        guide: fixedGuide(colorScheme),
        readme: fixedReadme(colorScheme),
        layoutNote: fixedLayoutNote(colorScheme),
        agents: `The site is ${colorScheme}-only: check UI changes in the Catppuccin ${flavorNames[colorScheme]} theme.`,
        checklist: `in the ${colorScheme}-only Catppuccin ${flavorNames[colorScheme]} theme.`,
      };

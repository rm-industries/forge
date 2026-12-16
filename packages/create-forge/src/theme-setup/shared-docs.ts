import type { ColorScheme, FixedColorScheme } from './shared.ts';

/** The scheme a fixed site leaves out, which its guide explains how to add back. */
export const otherScheme = { light: 'dark', dark: 'light' } as const satisfies Record<
  FixedColorScheme,
  FixedColorScheme
>;

/** Styling guidance every preset's theme guide ends its `## Change colors or add a theme` section with. */
export const sharedStyling = `Prefer daisyUI component classes in templates. Use Tailwind utilities only for
layout or behavior that daisyUI does not provide, and keep ordinary CSS in
\`src/styles/global.css\` or \`src/styles/print.css\`. Do not add component-local CSS
for patterns that belong to a shared primitive.
`;

/**
 * Wording that describes two supported color schemes, which a light-only or dark-only project's Markdown must not
 * contain. Light and dark operating-system preferences remain valid: fixed sites are still checked under both.
 */
export const twoModeWording = /\blight(?: \(Latte\))?(?:,|\s+and|\s+or)\s+dark\b(?!\s+operating-system)/iu;

/**
 * Preset-independent lines that name the supported color schemes outside the preset regions of {@link ThemeDocs}:
 * - focusIndicator: the focus item in docs/accessibility-checklist.md;
 * - reviewStep: the inspection step in the guide's `## Review accessibility`;
 * - browserTests: the browser coverage sentence in README.md (default starter only).
 */
export const schemeDocs = (colorScheme: ColorScheme) =>
  colorScheme === 'system'
    ? {
        focusIndicator: 'visible focus indicator in light\n      and dark modes.',
        reviewStep: '4. inspect light, dark, reduced-motion, and print behavior; and',
        browserTests: 'article pagination, light and dark\nthemes, keyboard use',
      }
    : {
        focusIndicator: `visible focus indicator in the\n      ${colorScheme}-only theme.`,
        reviewStep: `4. inspect the ${colorScheme}-only theme, reduced-motion, and print behavior; and`,
        browserTests: `article pagination, the ${colorScheme}-only\ntheme, keyboard use`,
      };

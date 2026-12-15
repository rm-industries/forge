import type { FixedColorScheme } from './shared.ts';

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

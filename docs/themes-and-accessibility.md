# Themes and accessibility

Forge starts with accessible daisyUI themes, bundled fonts, semantic layout
components, keyboard navigation, reduced-motion behavior, and automated
accessibility checks. Customization must preserve those user-facing guarantees.

## Theme presets and color schemes

Choose the palette and the supported color schemes when you create a site. The
generated guide describes the selected setup and how to change it later.

```sh
npm create @rm-industries/forge my-site -- --theme catppuccin --color-scheme light
```

`--color-scheme system` (the default) follows the visitor's operating-system
preference in CSS alone. `light` and `dark` ship one fixed palette that stays the
same under either preference, including its browser theme color and native
controls. Each flag defaults independently.

### Catppuccin preset

`--theme catppuccin` is the default. The system setup uses Latte for light and
Mocha for dark preferences and registers all four flavors as `data-theme`
values. Light-only sites ship just Latte and dark-only sites just Mocha, with
only that flavor's theme file and registration.

### Custom preset

`--theme custom` ships two independently designed neutral palettes,
`neutral-light` (default) and `neutral-dark` (dark preference), as native
[daisyUI theme](https://daisyui.com/docs/themes/) blocks in one editable
`src/styles/themes.css`, with no Catppuccin files or dependencies. To change
colors, paste CSS from the
[daisyUI theme generator](https://daisyui.com/theme-generator/) over a block,
keep its name and flags, and set that palette's `browserColor` in
`src/themes/site-theme.ts` to the hex equivalent of its `--color-base-100`.
`npm run test:unit` names the value when they disagree. Light-only and
dark-only custom sites ship just `neutral-light` or `neutral-dark` as the default
palette with no dark preference. Their generated guide explains how to add the
other scheme later, and the system guide how to remove one, by editing
`src/styles/themes.css` and `siteThemes` without rerunning Forge.

### Adopt custom palettes in an existing project

An existing project can switch from Catppuccin to editable daisyUI palettes by
hand. Forge does not need to run again.

1. Create `src/styles/themes.css` with one `@plugin "daisyui/theme"` block per
   palette. Start from Forge's
   [neutral palettes](../packages/create-forge/theme-presets/custom/src/styles/themes.css)
   or a [daisyUI theme generator](https://daisyui.com/theme-generator/) export.
   To follow the operating system, give the light palette `default: true` and
   the dark palette `prefersdark: true`. A light-only or dark-only site keeps one
   block with `default: true` and `prefersdark: false`. Set each block's
   `color-scheme`, and avoid built-in names such as `light` and `dark`, whose
   colors daisyUI merges into yours.
2. In `src/styles/global.css`, keep `@plugin 'daisyui' { themes: false; }`,
   delete the `@plugin '../themes/catppuccinTheme.<flavor>.ts';` lines, and add
   `@import './themes.css';` after the other `@import` lines. Delete the
   `src/themes/catppuccinTheme.<flavor>.ts` files.
3. Replace `src/themes/site-theme.ts` and `src/themes/site-theme.test.ts` with
   Forge's [custom settings](../packages/create-forge/theme-presets/custom/src/themes/site-theme.ts)
   and [settings test](../packages/create-forge/theme-presets/custom/src/themes/site-theme.test.ts).
   List your palettes in `siteThemes`, light first, with each `browserColor` set
   to the hex equivalent of its `--color-base-100`; `npm run test:unit` reports
   the value to use.
4. If `src/components/theme/ThemeHead.astro` imports `lightThemeColor` and
   `darkThemeColor`, replace it with the current
   [ThemeHead.astro](../templates/default/src/components/theme/ThemeHead.astro),
   which also emits `color-scheme` metadata, and use `manifestColor` for the
   `background_color` and `theme_color` in `src/pages/site.webmanifest.ts`. Copy
   [tests/theme.spec.ts](../templates/default/tests/theme.spec.ts) if the
   project does not have it; it reads its expectations from `siteThemes`.
5. Run `npm uninstall @catppuccin/daisyui @catppuccin/palette`, replace the
   `Catppuccin` and `Macchiato` words in `cspell.config.ts` with `oklch`, and
   update the theme text in `README.md`, `AGENTS.md`,
   `docs/guides/themes-and-accessibility.md`, and
   `docs/accessibility-checklist.md`.
6. Run `npm run format:fix`, then `npm run quality` to check formatting, lint,
   unused dependencies, unit tests, the build, the theme and accessibility
   specs, and Lighthouse.

## Choose a theme

The site follows the operating-system color preference: Latte is the default
light theme and Mocha is the dark theme. The switch happens in CSS, so it needs
no client-side JavaScript and follows preference changes immediately.

`src/themes/site-theme.ts` lists the supported themes in `siteThemes`: the
default theme first and the dark preference second. Each entry's `browserColor`
sets the browser theme color in `src/components/theme/ThemeHead.astro` and the
web app manifest, and its `colorScheme` sets the `color-scheme` metadata so
native controls match the palette.

The registered `data-theme` values are `latte`, `frappe`, `macchiato`, and
`mocha`. If a project adds a theme control, apply one of those values to the
document element, persist only a validated value, and retain an operating-system
fallback. Test the control with JavaScript disabled so content and navigation
remain usable.

## Change colors or add a theme

Keep theme values in `src/themes/` instead of scattering colors through Astro
components. Each Catppuccin flavor has a `src/themes/catppuccinTheme.<flavor>.ts`
file, registered by an `@plugin` line in `src/styles/global.css`, and every
registered flavor is listed in `selectableThemes`. `src/themes/site-theme.test.ts`
checks that the settings, the registrations, and the browser colors agree.

To support only the light color scheme, make `catppuccinTheme('latte')` the
only `siteThemes` entry, then delete the other flavors' theme files, their
`@plugin` lines, and their `selectableThemes` values. For dark only, keep
`catppuccinTheme('mocha')` instead and remove the others. The browser theme
color, manifest, and `color-scheme` metadata follow `siteThemes`.

Prefer daisyUI component classes in templates. Use Tailwind utilities only for
layout or behavior that daisyUI does not provide, and keep ordinary CSS in
`src/styles/global.css` or `src/styles/print.css`. Do not add component-local CSS
for patterns that belong to a shared primitive.

## Check theme changes

After changing a theme, inspect text, links, controls, focus indicators, code,
cards, and article typography under light and dark operating-system
preferences. Then run:

```sh
npm run lint:css
npm run build
npm run test:e2e
npm run lighthouse:ci
```

`tests/theme.spec.ts` checks the rendered palette, the `color-scheme`, and the
browser theme color for each operating-system preference, also with JavaScript
disabled. It also selects each registered `data-theme` value and checks that it
renders its own palette, with text and background suited to its `color-scheme`.

## Replace fonts

Fira Sans and Fira Code are installed through Fontsource and imported by
`src/styles/global.css`; no remote font service is used. To replace them:

```sh
npm uninstall @fontsource/fira-sans @fontsource/fira-code
npm install @fontsource/inter @fontsource/source-code-pro
```

Replace the imports and the `--font-sans` and `--font-mono` values in
`src/styles/global.css`. Import only weights the site uses. For system fonts,
remove the Fontsource packages and imports and retain suitable generic fallback
families.

Run `npm run build` after changing fonts. Missing weights fail at build time;
unexpected transfer growth fails the Lighthouse budget.

## Preserve layout semantics

- Wrap pages in `src/layouts/BaseLayout.astro`.
- Keep one level-one heading that identifies each page.
- Do not add a second `main` landmark inside the layout.
- Use real links and buttons rather than clickable generic elements.
- Preserve the skip link, visible focus states, current-page indication, and
  named navigation.
- Use `navigation/Pagination.astro` only with real previous and next routes.
- Use the shared container and card primitives before creating a new variant.

## Review accessibility

Automation catches many regressions but cannot judge wording, reading order,
alternative-text quality, or every visual state. After changing content,
navigation, themes, components, or interaction:

1. run `npm run test:a11y`;
2. complete `docs/accessibility-checklist.md` with the actual date, browsers,
   screen sizes, input methods, and result;
3. test keyboard-only use at desktop and mobile widths;
4. inspect light, dark, reduced-motion, and print behavior; and
5. record unresolved failures as issues rather than checking an unverified item.

The CMS interface is supplied by Sveltia and is outside the template's public
site audit. Evaluate that interface with the people who will edit the site.

See the [accessibility review checklist](../templates/default/docs/accessibility-checklist.md) and
[performance budget](../templates/default/docs/performance-budget.md) for the enforced baseline.

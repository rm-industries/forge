# Changelog

## 0.1.7

- Update the native Oxfmt engine from 0.82.0 to 0.83.0.
- Format Astro code blocks in Markdown to match the CLI.
- Upgrade `@rm-industries/browser-oxfmt` to `0.1.7` and `oxfmt` to `0.83.0` together.
  Review formatting changes in Astro files and fenced Astro examples before committing.

## 0.1.6

- Refresh locked Rust build dependencies while retaining Oxfmt 0.82.0.
  Existing consumers require no migration.

## 0.1.5

- Update the native Oxfmt engine from 0.78.0 to 0.82.0.

## 0.1.4

- Update the EditorConfig runtime dependency and locked Rust build dependencies.
  Update npm discovery keywords. Existing consumers require no migration.

## 0.1.3

- Update the native Oxfmt engine from 0.74.0 to 0.78.0.

## 0.1.2

- Update the native Oxfmt engine from 0.72.0 to 0.74.0.

## 0.1.1

- Allow uniform browser policy when validated Oxfmt overrides provably cannot
  affect supported Markdown filenames, including JSON-only width overrides.
- Account for complete exclusions without scanning existing articles. Ambiguous
  or potentially applicable Markdown overrides still fail with a configuration
  diagnostic. Existing syntax, option and nested-configuration restrictions remain.
- Keep the embedded Oxfmt engine at 0.72.0; existing consumers need no migration.

## 0.1.0

- Derive serializable browser policy at build time from the installed Oxfmt
  configuration and EditorConfig, with explicit unsupported-policy diagnostics.

- Add asynchronous native Oxfmt 0.72.0 Markdown formatting in a reusable browser
  worker with precompiled WASM, typed options, and structured errors.
- Support native YAML, JavaScript, TypeScript, CSS, and nested Markdown embeds.
- Preserve Tailwind class order under the documented maintainer-approved
  exception; browser and repository sorting are not identical.

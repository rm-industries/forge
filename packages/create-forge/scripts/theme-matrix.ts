import { execFile } from 'node:child_process';
import { access, readdir, readFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { validateInternalLinks } from '../../../scripts/validate-documentation.ts';
import { filesMatching } from '../src/theme-setup/project-files.ts';
import { twoModeWording } from '../src/theme-setup/shared-docs.ts';
import { catppuccinEntries } from './theme-matrix/catppuccin.ts';
import { customEntries } from './theme-matrix/custom.ts';
import type { ThemeMatrixEntry } from './theme-matrix/types.ts';

const execute = promisify(execFile);
const run = (executable: string, cwd: string, args: string[]) =>
  execute(executable, args, { cwd, maxBuffer: 10 * 1024 * 1024 });

export const themeMatrixEntries: ThemeMatrixEntry[] = [...catppuccinEntries, ...customEntries];

const metaPattern = /<meta name="(theme-color|color-scheme)"([^>]*)>/gu;
const attributePattern = /(content|media)="([^"]*)"/gu;
const dataThemePattern = /\[data-theme=["']?([\w-]+)["']?\]/gu;
const defaultThemePattern = /:where\(:root\)[^{]*?\[data-theme=["']?([\w-]+)["']?\]/u;
const darkPreferenceRule = '@media (prefers-color-scheme:dark){:root:not([data-theme])';
/** Installed dependencies and build output are not part of the generated project's own files. */
const ignoredDirectories = ['node_modules', 'dist', '.astro'];

const builtCss = async (directory: string) => {
  const assets = join(directory, 'dist', '_astro');
  const names = (await readdir(assets)).filter((name) => name.endsWith('.css'));
  return (await Promise.all(names.map((name) => readFile(join(assets, name), 'utf8')))).join('\n');
};

const renderedMetadata = (html: string) =>
  [...html.matchAll(metaPattern)].map(([, name, attributes]) => ({
    name,
    ...Object.fromEntries([...attributes!.matchAll(attributePattern)].map(([, key, value]) => [key, value])),
  }));

const assertEntry = async (directory: string, entry: ThemeMatrixEntry) => {
  const fail = (message: string): never => {
    throw new Error(`Theme matrix ${directory}: ${message}`);
  };
  const followsSystem = entry.themes.length > 1;
  const expectedMetadata = [
    ...entry.themes.map((theme) => ({
      name: 'theme-color',
      content: theme.browserColor,
      ...(followsSystem ? { media: `(prefers-color-scheme: ${theme.colorScheme})` } : {}),
    })),
    { name: 'color-scheme', content: entry.themes.map((theme) => theme.colorScheme).join(' ') },
  ];
  const metadata = renderedMetadata(await readFile(join(directory, 'dist/index.html'), 'utf8'));
  if (JSON.stringify(metadata) !== JSON.stringify(expectedMetadata))
    fail(`expected browser metadata ${JSON.stringify(expectedMetadata)}, got ${JSON.stringify(metadata)}`);

  const manifest = JSON.parse(await readFile(join(directory, 'dist/site.webmanifest'), 'utf8')) as {
    theme_color?: string;
    background_color?: string;
  };
  const manifestColor = entry.themes.at(-1)!.browserColor;
  if (manifest.theme_color !== manifestColor || manifest.background_color !== manifestColor)
    fail(`expected manifest color ${manifestColor}`);

  const css = await builtCss(directory);
  const dataThemes = [...new Set([...css.matchAll(dataThemePattern)].map((match) => match[1]))].sort();
  if (dataThemes.join(',') !== [...entry.dataThemes].sort().join(','))
    fail(`expected data-theme selectors ${entry.dataThemes.join(', ')}, got ${dataThemes.join(', ')}`);
  if (defaultThemePattern.exec(css)?.[1] !== entry.themes[0]!.name)
    fail(`expected ${entry.themes[0]!.name} as the default palette`);
  if (css.includes(darkPreferenceRule) !== followsSystem)
    fail(followsSystem ? 'missing the dark preference rule' : 'a fixed scheme must not follow the OS preference');

  for (const path of entry.absentFiles ?? []) {
    try {
      await access(join(directory, path));
      fail(`unexpected file ${path}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  const packageMetadata = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')) as Record<
    string,
    Record<string, string> | undefined
  >;
  for (const dependency of entry.absentDependencies ?? []) {
    if (packageMetadata.dependencies?.[dependency] ?? packageMetadata.devDependencies?.[dependency])
      fail(`unexpected dependency ${dependency}`);
  }
  for (const [path, phrases] of Object.entries(entry.docPhrases ?? {})) {
    const markdown = await readFile(join(directory, path), 'utf8');
    for (const phrase of phrases) if (!markdown.includes(phrase)) fail(`${path} is missing "${phrase}"`);
  }
  if (!followsSystem) {
    const twoModeDocs = await filesMatching(directory, twoModeWording, {
      skipDirectories: ignoredDirectories,
      include: (path) => path.endsWith('.md'),
    });
    if (twoModeDocs.length) fail(`a fixed scheme's ${twoModeDocs.join(', ')} describe two color schemes`);
  }
  if (entry.forbidden) {
    const offending = await filesMatching(directory, entry.forbidden, { skipDirectories: ignoredDirectories });
    if (offending.length) fail(`${offending.join(', ')} match ${entry.forbidden}`);
  }
};

/** Unsupported --theme and --color-scheme values fail with the supported choices and create nothing. */
export const assertThemeFlagErrors = async (executable: string, fixtureDirectory: string) => {
  for (const [flag, value, choices] of [
    ['--theme', 'dracula', 'catppuccin, custom'],
    ['--color-scheme', 'auto', 'system, light, dark'],
  ] as const) {
    const directory = join(fixtureDirectory, `theme-invalid-${value}`);
    let exitCode: unknown;
    let output = '';
    try {
      await run(executable, fixtureDirectory, [directory, '--yes', '--no-install', '--no-git', flag, value]);
    } catch (error) {
      ({ code: exitCode, stdout: output = '' } = error as { code?: unknown; stdout?: string });
    }
    if (exitCode !== 1 || !output.includes(`argument '${value}' is invalid. Allowed choices are ${choices}.`))
      throw new Error(`${flag} ${value} must fail with the supported choices: ${output}`);
    try {
      await access(directory);
      throw new Error(`${flag} ${value} must not create a project.`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
};

/**
 * Generates every theme setup for one starter without installing (reusing an installed site's dependencies),
 * checks its formatting and types, runs its unit tests (including its site-theme settings test) with their coverage
 * thresholds, builds it and runs its Markdown, spelling, unused-dependency and internal-link checks.
 */
export const assertThemeMatrix = async (
  executable: string,
  fixtureDirectory: string,
  starter: 'default' | 'minimal',
  installed: string,
) => {
  for (const entry of themeMatrixEntries) {
    const directory = join(fixtureDirectory, `theme-${starter}-${entry.name}`);
    await run(executable, fixtureDirectory, [
      directory,
      '--yes',
      '--starter',
      starter,
      '--no-install',
      '--no-git',
      ...entry.args,
    ]);
    await symlink(join(installed, 'node_modules'), join(directory, 'node_modules'), 'junction');
    for (const script of [
      'format',
      'typecheck',
      'test:coverage',
      'build',
      'lint:markdown',
      'spellcheck',
      'audit:unused',
    ]) {
      await run('npm', directory, ['run', script]);
    }
    const linkProblems = await validateInternalLinks(directory);
    if (linkProblems.length) throw new Error(`Theme matrix ${directory}: ${JSON.stringify(linkProblems)}`);
    await assertEntry(directory, entry);
  }
  console.log(`Verified ${themeMatrixEntries.length} theme setups for the ${starter} starter.`);
};

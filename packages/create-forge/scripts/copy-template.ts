import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { templateTokens } from '../src/template-tokens.ts';
import { copyMinimalTemplate } from './copy-minimal-template.ts';

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = resolve(packageDirectory, '..', '..');
const sourceDirectory = join(repositoryRoot, 'templates', 'default');
const destinationDirectory = join(packageDirectory, 'dist', 'template');
const excludedNames = new Set([
  '.astro',
  '.lighthouseci',
  'coverage',
  'dist',
  'node_modules',
  'package-lock.json',
  'playwright-report',
  'test-results',
]);

await rm(destinationDirectory, { recursive: true, force: true });
await mkdir(dirname(destinationDirectory), { recursive: true });
await cp(sourceDirectory, destinationDirectory, {
  recursive: true,
  filter: (source) => !excludedNames.has(source.split(sep).at(-1) ?? ''),
});
await rename(join(destinationDirectory, '.gitignore'), join(destinationDirectory, '.gitignore.template'));

const packagePath = join(destinationDirectory, 'package.json');
const metadata = JSON.parse(await readFile(packagePath, 'utf8')) as { name?: string };
metadata.name = templateTokens.packageName;
await writeFile(packagePath, `${JSON.stringify(metadata, undefined, 2)}\n`);

const siteConfigPath = join(destinationDirectory, 'src', 'config', 'site.ts');
const tokenizedSiteConfig = (await readFile(siteConfigPath, 'utf8'))
  .replace("name: 'Forge',", `name: '${templateTokens.siteName}',`)
  .replace(
    "description: 'A content-driven website created with Forge.',",
    `description: '${templateTokens.description}',`,
  )
  .replace("author: 'Site Author',", `author: '${templateTokens.author}',`)
  .replace("kind: 'organization'", `kind: '${templateTokens.publisher}'`)
  .replace("publishMode: 'direct',", "publishMode: '" + templateTokens.cmsPublishMode + "',")
  .replace("repository: '',", `repository: '${templateTokens.repository}',`);
for (const token of [
  templateTokens.siteName,
  templateTokens.description,
  templateTokens.author,
  templateTokens.repository,
  templateTokens.publisher,
  templateTokens.cmsPublishMode,
]) {
  if (!tokenizedSiteConfig.includes(token)) throw new Error(`Could not inject template token ${token}.`);
}
await writeFile(siteConfigPath, tokenizedSiteConfig);
const astroConfigPath = join(destinationDirectory, 'astro.config.ts');
const astroConfig = (await readFile(astroConfigPath, 'utf8')).replace(
  "'https://example.com'",
  `'${templateTokens.url}'`,
);
if (!astroConfig.includes(templateTokens.url))
  throw new Error(`Could not inject template token ${templateTokens.url}.`);
await writeFile(astroConfigPath, astroConfig);

const dependabotPath = join(destinationDirectory, '.github', 'dependabot.yml');
const dependabot = (await readFile(dependabotPath, 'utf8')).replace(
  '  - package-ecosystem: npm\n    directory: /',
  `  - package-ecosystem: npm\n    directory: ${templateTokens.dependabotDirectory}`,
);
await writeFile(dependabotPath, dependabot);

await copyMinimalTemplate(destinationDirectory, join(packageDirectory, 'dist', 'minimal'));

const cloudflareDirectory = join(packageDirectory, 'dist', 'cloudflare');
await mkdir(cloudflareDirectory, { recursive: true });
const packageMetadata = JSON.parse(await readFile(join(packageDirectory, 'package.json'), 'utf8')) as {
  devDependencies: Record<string, string>;
};
const wrangler = packageMetadata.devDependencies.wrangler;
if (!wrangler) throw new Error('Create-forge development dependencies are missing Wrangler.');
await writeFile(
  join(cloudflareDirectory, 'package.json'),
  `${JSON.stringify({ devDependencies: { wrangler } }, undefined, 2)}\n`,
);

// Theme presets add or replace project files at generation time (see src/theme-setup/).
await cp(join(packageDirectory, 'theme-presets'), join(packageDirectory, 'dist', 'theme-presets'), {
  recursive: true,
});

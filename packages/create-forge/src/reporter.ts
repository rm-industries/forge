import { isAbsolute, relative } from 'node:path';

import { productionDeployment } from './ci/deployment.ts';
import { githubSetupReminders } from './github-setup.ts';
import type { GeneratorOptions } from './options';

const unquotedShellPathPattern = /^[\w./@-]+$/u;

type CompletionContext = {
  destination: string;
  cwd?: string;
  color?: boolean;
  skippedConfiguration?: string[];
};

const ansi = {
  bold: (value: string) => `\u001B[1m${value}\u001B[22m`,
  green: (value: string) => `\u001B[32m${value}\u001B[39m`,
};

const commandPath = (path: string) => {
  if (unquotedShellPathPattern.test(path)) return path;
  return `"${path.replaceAll('"', '\\"')}"`;
};

const displayDestination = (destination: string, cwd: string) => {
  const path = relative(cwd, destination);
  if (!path) return '.';
  return isAbsolute(path) ? destination : path;
};

export const supportsColor = (environment: NodeJS.ProcessEnv = process.env, terminal = Boolean(process.stdout.isTTY)) =>
  terminal && environment.NO_COLOR === undefined;

export const formatCompletion = (options: GeneratorOptions, context: CompletionContext) => {
  const cwd = context.cwd ?? process.cwd();
  const color = context.color ?? supportsColor();
  const decorate = color ? ansi : { bold: (value: string) => value, green: (value: string) => value };
  const destination = displayDestination(context.destination, cwd);
  const commands = [
    ...(destination === '.' ? [] : [`cd ${commandPath(destination)}`]),
    ...(options.install ? [] : ['npm install # creates your lockfile; use npm ci for later installs']),
    'npm run dev',
  ];

  const production = productionDeployment(options.deployments ?? []);
  let deploymentReport = options.deployments?.length
    ? `\n  Production deployment: ${production ? `${production.name} (${production.sourceBranch})` : 'none'}`
    : '';
  if (options.starter !== 'minimal')
    for (const deployment of options.deployments ?? [])
      if (deployment !== production && deployment.cms)
        deploymentReport += `\n  Warning: ${deployment.name} CMS writes to the configured branch, which may be production.`;
  if (options.deployments?.some(({ target }) => target === 'cloudflare-pages'))
    deploymentReport += '\n  Before pushing, complete Cloudflare Pages setup in README.md.';
  const reminders = githubSetupReminders(options.ciProviders);
  const githubSetup = reminders.length
    ? `${decorate.bold('GitHub setup')}\n${reminders.map((reminder) => `  ${reminder}`).join('\n')}\n\n`
    : '';
  const skipped = context.skippedConfiguration?.length
    ? `\n${decorate.bold('Preserved existing configuration')}\n${context.skippedConfiguration.map((path) => `  ${path}`).join('\n')}\n`
    : '';
  return `${decorate.green('✓')} Created ${options.siteName} in ${destination}\n\n${decorate.bold('Setup')}\n  Dependencies: ${options.install ? 'installed' : 'skipped'}\n  Git repository: ${options.git ? 'initialized' : 'skipped'}${deploymentReport}\n\n${skipped}${githubSetup}${decorate.bold('Next steps')}\n${commands.map((command) => `  ${command}`).join('\n')}\n`;
};

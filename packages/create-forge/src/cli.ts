import { Command, CommanderError, Option } from 'commander';

import type { GeneratorOptions, ProvidedOptions } from './options';
import { clackPrompts, type PromptAdapter } from './prompts';
import { CancellationError, resolveOptions } from './resolve-options';
import { InputError } from './validation';

export type CliResult = { output: string; exitCode: number; options?: GeneratorOptions };
export type CliContext = { interactive?: boolean; prompts?: PromptAdapter };

const hasBoth = (args: readonly string[], positive: string, negative: string) =>
  args.includes(positive) && args.includes(negative);

const parseArguments = (args: readonly string[], version: string) => {
  let output = '';
  const program = new Command()
    .name('create-forge')
    .description('Create a content-driven Forge website')
    .argument('[destination]', 'directory where the project will be created')
    .option('--repository-root <path>', 'repository root (defaults to the project directory)')
    .option('--ci-prefix <name>', 'workflow filename prefix (defaults to the relative project directory)')
    .option('--ci-providers <providers>', 'comma-separated CI providers: github,gitlab (default: github)')
    .option('--primary-ci <provider>', 'primary CI provider (defaults to github when enabled)')
    .option(
      '--deployment <json>',
      'deployment environment JSON (repeatable; one environment per branch)',
      (value: string, previous: unknown[]) => {
        try {
          return [...previous, JSON.parse(value) as unknown];
        } catch {
          throw new InputError('--deployment requires a valid JSON object');
        }
      },
      [],
    )
    .option('--node-version <major>', 'Node.js major for generated CI: 22,24,26 (default: 26)')
    .addOption(new Option('--starter <preset>', 'site starter (default: default)').choices(['default', 'minimal']))
    .addOption(
      new Option('--theme <preset>', 'starter palette (default: catppuccin)').choices(['catppuccin', 'custom']),
    )
    .addOption(
      new Option('--color-scheme <mode>', 'supported color schemes (default: system)').choices([
        'system',
        'light',
        'dark',
      ]),
    )
    .option('--name <name>', 'npm package name (defaults to the directory basename)')
    .option('--site-name <name>', 'site name')
    .option('--description <text>', 'site description')
    .addOption(
      new Option('--publisher <kind>', 'publisher kind (default: organization)').choices([
        'person',
        'organization',
        'local-business',
      ]),
    )
    .option('--author <name>', 'site author')
    .option('--url <url>', 'absolute canonical HTTP(S) URL')
    .option('--repository <owner/repository>', 'GitHub repository or an empty value')
    .addOption(
      new Option('--cms-publish-mode <mode>', 'CMS publishing mode (default: direct)').choices(['direct', 'editorial']),
    )
    .option('--security-txt', 'configure security.txt for a root HTTPS deployment')
    .option(
      '--security-contact <uri>',
      'monitored security.txt contact URI (repeatable in preference order)',
      (value: string, previous: string[] = []) => [...previous, value],
    )
    .option('--security-expires <timestamp>', 'fixed security.txt expiration in RFC 3339 format')
    .option('--security-rolling <months>', 'rolling security.txt expiration in calendar months (2–12, suggested: 6)')
    .addOption(new Option('--install', 'install dependencies'))
    .addOption(new Option('--no-install', 'do not install dependencies'))
    .addOption(new Option('--git', 'initialize a Git repository'))
    .addOption(new Option('--no-git', 'do not initialize a Git repository'))
    .option('-y, --yes', 'use documented defaults without prompting', false)
    .version(version, '-v, --version', 'show the installed package version')
    .helpOption('-h, --help', 'show this help message')
    .showHelpAfterError()
    .allowExcessArguments(false)
    .exitOverride()
    .configureOutput({
      writeOut: (value) => {
        output += value;
      },
      writeErr: (value) => {
        output += value;
      },
    });

  try {
    program.parse(args, { from: 'user' });
  } catch (error) {
    if (error instanceof InputError) return { output: `error: ${error.message}\n`, exitCode: 1 } as const;
    if (error instanceof CommanderError) return { output, exitCode: error.exitCode } as const;
    throw error;
  }

  if (hasBoth(args, '--install', '--no-install')) {
    return { output: 'error: --install cannot be used with --no-install\n', exitCode: 1 } as const;
  }
  if (hasBoth(args, '--git', '--no-git')) {
    return { output: 'error: --git cannot be used with --no-git\n', exitCode: 1 } as const;
  }

  const raw = program.opts();
  const provided: ProvidedOptions = {
    destination: program.args[0],
    repositoryRoot: raw.repositoryRoot,
    ciPrefix: raw.ciPrefix,
    ciProviders: raw.ciProviders?.split(',').map((value: string) => value.trim()),
    primaryCi: raw.primaryCi,
    deployments: raw.deployment.length ? raw.deployment : undefined,
    nodeVersion: raw.nodeVersion,
    starter: raw.starter,
    theme: raw.theme,
    colorScheme: raw.colorScheme,
    packageName: raw.name,
    siteName: raw.siteName,
    description: raw.description,
    author: raw.author,
    url: raw.url,
    repository: raw.repository,
    publisher: raw.publisher,
    cmsPublishMode: raw.cmsPublishMode,
    securityTxt: raw.securityTxt,
    securityContacts: raw.securityContact,
    securityExpires: raw.securityExpires,
    securityRolling: raw.securityRolling,
    install: raw.install,
    git: raw.git,
    yes: raw.yes,
  };
  return { provided } as const;
};

export const runCli = async (
  args: readonly string[],
  version: string,
  context: CliContext = {},
): Promise<CliResult> => {
  const parsed = parseArguments(args, version);
  if (!('provided' in parsed)) return parsed;

  try {
    const options = await resolveOptions(parsed.provided, {
      interactive: context.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY),
      prompts: context.prompts ?? clackPrompts,
    });
    return { output: '', exitCode: 0, options };
  } catch (error) {
    if (error instanceof CancellationError) return { output: `${error.message}\n`, exitCode: 1 };
    if (error instanceof Error) return { output: `error: ${error.message}\n`, exitCode: 1 };
    throw error;
  }
};

import {
  renderSecurityTxt,
  validateFixedExpiration,
  validateRollingMonths,
  validateSecurityContacts,
  type SecurityConfig,
} from '../../../templates/default/src/integrations/security-txt/render.ts';
import { normalizePublicSite } from '../../../templates/default/src/lib/public-site.ts';
import { resolveDeployments } from './ci/deployment.ts';
import { generationOptionsSchema } from './ci/generation-options.ts';
import { validateCiPrefix } from './ci/paths';
import { usesGithubActions } from './github-setup.ts';
import {
  defaultDescription,
  defaultUrl,
  derivePackageName,
  humanizePackageName,
  type GeneratorOptions,
  type ProvidedOptions,
} from './options';
import type { PromptAdapter, TextPrompt } from './prompts';
import {
  InputError,
  validateDestination,
  validatePackageName,
  validatePlainText,
  validateRepository,
  validateUrl,
} from './validation';

export class CancellationError extends Error {}

type ResolutionContext = { interactive: boolean; prompts: PromptAdapter };

const textValidation = (validator: (value: string) => string) => (value: string | undefined) => {
  try {
    validator(value ?? '');
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : 'Invalid value';
  }
};

const promptText = async (prompts: PromptAdapter, options: TextPrompt) => {
  const value = await prompts.text(options);
  if (prompts.isCancel(value)) throw new CancellationError('Project creation cancelled.');
  return String(value);
};

const promptConfirm = async (prompts: PromptAdapter, message: string, initialValue = true) => {
  const value = await prompts.confirm({ message, initialValue });
  if (prompts.isCancel(value)) throw new CancellationError('Project creation cancelled.');
  return Boolean(value);
};

const readContacts = (value: string) => value.trim().split(/\s+/u);
const readRollingMonths = (value: string) => validateRollingMonths(/^\d+$/u.test(value) ? Number(value) : NaN);

const resolveSecurity = async (
  provided: ProvidedOptions,
  { interactive, prompts }: ResolutionContext,
  siteUrls: string[],
): Promise<SecurityConfig | undefined> => {
  const canPrompt = interactive && !provided.yes;
  if (provided.securityExpires !== undefined && provided.securityRolling !== undefined) {
    throw new InputError('security.txt accepts either --security-expires or --security-rolling.');
  }
  const enabled =
    provided.securityTxt ||
    provided.securityContacts !== undefined ||
    provided.securityExpires !== undefined ||
    provided.securityRolling !== undefined ||
    (canPrompt && (await promptConfirm(prompts, 'Publish a security.txt for vulnerability reports?', false)));
  if (!enabled) return undefined;

  const contacts =
    provided.securityContacts ??
    (canPrompt
      ? readContacts(
          await promptText(prompts, {
            message:
              'Which monitored contact URIs should receive reports? Enter them in preference order, separated by spaces.',
            placeholder: 'mailto:security@example.com https://example.com/report',
            validate: textValidation((value) => {
              validateSecurityContacts(readContacts(value));
              return value;
            }),
          }),
        )
      : []);
  const rolling =
    provided.securityRolling !== undefined ||
    (provided.securityExpires === undefined &&
      canPrompt &&
      (await promptConfirm(prompts, 'Use a rolling security.txt expiration?', true)));
  const expiration: SecurityConfig['expiration'] = rolling
    ? {
        months: readRollingMonths(
          provided.securityRolling ??
            (await promptText(prompts, {
              message: 'How many calendar months should security.txt stay valid after each build?',
              initialValue: '6',
              validate: textValidation((value) => String(readRollingMonths(value))),
            })),
        ),
      }
    : {
        fixed:
          provided.securityExpires ??
          (canPrompt
            ? await promptText(prompts, {
                message: 'When should security.txt expire? Enter a future RFC 3339 timestamp.',
                placeholder: 'YYYY-MM-DDTHH:MM:SSZ',
                validate: textValidation(validateFixedExpiration),
              })
            : ''),
      };
  const security = { contacts, expiration };
  for (const value of siteUrls) {
    const site = normalizePublicSite(value);
    renderSecurityTxt(security, site.href, site.pathname);
  }
  return security;
};

const hasEveryExplicitValue = (options: ProvidedOptions) =>
  options.destination !== undefined &&
  options.packageName !== undefined &&
  options.siteName !== undefined &&
  options.description !== undefined &&
  options.author !== undefined &&
  options.url !== undefined &&
  options.repository !== undefined &&
  options.install !== undefined &&
  options.git !== undefined;

export const resolveOptions = async (
  provided: ProvidedOptions,
  { interactive, prompts }: ResolutionContext,
): Promise<GeneratorOptions> => {
  const useDefaults = provided.yes;
  if (provided.starter === 'minimal' && provided.cmsPublishMode !== undefined)
    throw new InputError('--cms-publish-mode requires the default starter.');
  const nodeVersion = generationOptionsSchema.shape.nodeVersion.safeParse(provided.nodeVersion);
  if (!nodeVersion.success) throw new InputError('--node-version must be a supported Node.js major: 22,24,26');
  const providers = generationOptionsSchema.shape.providers.safeParse(provided.ciProviders ?? ['github']);
  if (!providers.success)
    throw new InputError('--ci-providers must be a non-empty list of unique providers: github,gitlab');
  if (provided.primaryCi !== undefined && !providers.data.includes(provided.primaryCi))
    throw new InputError('--primary-ci must be one of the enabled CI providers');
  const primary = provided.primaryCi ?? (usesGithubActions(providers.data) ? 'github' : 'gitlab');
  const deployments = resolveDeployments(provided.deployments, primary);
  if (!interactive && !useDefaults && !hasEveryExplicitValue(provided)) {
    throw new InputError(
      'Non-interactive use requires --yes or explicit values for every generator option. Run create-forge --help for details.',
    );
  }

  const destination = validateDestination(
    provided.destination ??
      (useDefaults
        ? '.'
        : await promptText(prompts, {
            message: 'Where should we create your project?',
            placeholder: '.',
            initialValue: '.',
            validate: textValidation(validateDestination),
          })),
  );
  const repositoryRoot = validateDestination(provided.repositoryRoot ?? destination);
  const derivedPackageName = derivePackageName(destination);
  const packageName = validatePackageName(
    provided.packageName ??
      (useDefaults
        ? derivedPackageName
        : await promptText(prompts, {
            message: 'What should the npm package be named?',
            initialValue: derivedPackageName,
            validate: textValidation(validatePackageName),
          })),
  );
  const defaultSiteName = humanizePackageName(packageName);
  const siteName = validatePlainText(
    '--site-name',
    provided.siteName ??
      (useDefaults
        ? defaultSiteName
        : await promptText(prompts, {
            message: 'What should the site be called?',
            initialValue: defaultSiteName,
            validate: textValidation((value) => validatePlainText('--site-name', value, true)),
          })),
    true,
  );
  const description = validatePlainText(
    '--description',
    provided.description ??
      (useDefaults
        ? defaultDescription
        : await promptText(prompts, {
            message: 'How would you describe the site?',
            initialValue: defaultDescription,
            validate: textValidation((value) => validatePlainText('--description', value)),
          })),
  );
  const author = validatePlainText(
    '--author',
    provided.author ??
      (useDefaults
        ? ''
        : await promptText(prompts, {
            message: 'Who is the site author?',
            placeholder: 'Optional',
            validate: textValidation((value) => validatePlainText('--author', value)),
          })),
  );
  const url = validateUrl(
    provided.url ??
      (useDefaults
        ? defaultUrl
        : await promptText(prompts, {
            message: 'What is the canonical site URL?',
            initialValue: defaultUrl,
            validate: textValidation(validateUrl),
          })),
  );
  const repository = validateRepository(
    provided.repository ??
      (useDefaults
        ? ''
        : await promptText(prompts, {
            message: 'What is the GitHub repository?',
            placeholder: 'owner/repository (optional)',
            validate: textValidation(validateRepository),
          })),
  );
  const install = provided.install ?? (useDefaults ? true : await promptConfirm(prompts, 'Install dependencies?'));
  const git = provided.git ?? (useDefaults ? true : await promptConfirm(prompts, 'Initialize a Git repository?'));
  const security = await resolveSecurity(
    provided,
    { interactive, prompts },
    deployments.length ? deployments.map((deployment) => deployment.url ?? url) : [url],
  );

  return {
    destination,
    repositoryRoot,
    ...(provided.deployments === undefined ? {} : { deployments }),
    ...(provided.starter === undefined ? {} : { starter: provided.starter }),
    ...(provided.theme === undefined ? {} : { theme: provided.theme }),
    ...(provided.colorScheme === undefined ? {} : { colorScheme: provided.colorScheme }),
    packageName,
    siteName,
    description,
    author,
    url,
    repository,
    install,
    git,
    ...(provided.publisher === undefined ? {} : { publisher: provided.publisher }),
    ...(provided.cmsPublishMode === undefined ? {} : { cmsPublishMode: provided.cmsPublishMode }),
    ...(security === undefined ? {} : { security }),
    ...(provided.nodeVersion === undefined ? {} : { nodeVersion: nodeVersion.data }),
    ...(provided.ciProviders === undefined ? {} : { ciProviders: providers.data }),
    ...(provided.primaryCi === undefined ? {} : { primaryCi: provided.primaryCi }),
    ...(provided.ciPrefix === undefined ? {} : { ciPrefix: validateCiPrefix(provided.ciPrefix) }),
  };
};

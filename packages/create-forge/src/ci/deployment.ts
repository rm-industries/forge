import { z } from 'zod';

const environmentNamePattern = /^[a-z][a-z0-9-]*$/;
const invalidBranchCharacterPattern = /[~^:?*$[\]\\]/u;
const hasControlOrSpace = (value: string) => [...value].some((character) => character <= ' ' || character === '\u007f');
const expressionMarkerPattern = /\$\{\{|\$\{/;

const sourceBranchSchema = z
  .string()
  .min(1)
  .refine(
    (branch) =>
      !hasControlOrSpace(branch) &&
      !invalidBranchCharacterPattern.test(branch) &&
      !expressionMarkerPattern.test(branch) &&
      !branch.startsWith('-') &&
      !branch.startsWith('refs/') &&
      branch !== '@' &&
      !branch.includes('..') &&
      !branch.includes('@{') &&
      branch
        .split('/')
        .every((part) => part.length > 0 && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock')),
    'Invalid deployment source branch',
  );
const deploymentUrlSchema = z
  .string()
  .refine((value) => !hasControlOrSpace(value) && !value.includes('$'), 'Invalid deployment URL')
  .pipe(z.url())
  .refine((value) => {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !expressionMarkerPattern.test(value)
    );
  }, 'Invalid deployment URL');

const headerNamePattern = /^(?!host$|proxy-)[a-z0-9-]+$/i;
const secretNamePattern = /^(?!github_)[a-z_][a-z0-9_]*$/i;
const smokeHeaders = z
  .record(z.string().regex(headerNamePattern), z.string().regex(secretNamePattern))
  .refine((headers) => {
    const names = Object.keys(headers);
    return new Set(names.map((name) => name.toLowerCase())).size === names.length;
  }, 'Smoke header names must be unique ignoring case');

const environmentFields = {
  name: z.string().regex(environmentNamePattern, 'Invalid deployment environment name').max(80),
  sourceBranch: sourceBranchSchema,
  indexable: z.boolean().optional(),
  cms: z.boolean().optional(),
  smokeHeaders: smokeHeaders.optional(),
  syncBranch: z.boolean().optional(),
};
const pagesPathPrefixPattern = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;
const cloudflareProjectNamePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const deploymentEnvironmentSchema = z.discriminatedUnion('target', [
  z.strictObject({
    ...environmentFields,
    target: z.literal('github-pages'),
    url: deploymentUrlSchema.optional(),
  }),
  z
    .strictObject({
      ...environmentFields,
      target: z.literal('gitlab-pages'),
      pathPrefix: z.string().regex(pagesPathPrefixPattern, 'Invalid GitLab Pages path prefix').max(63).optional(),
      url: deploymentUrlSchema.optional(),
    })
    .refine(
      (deployment) =>
        !deployment.pathPrefix ||
        (deployment.url !== undefined &&
          URL.canParse(deployment.url) &&
          new URL(deployment.url).pathname.split('/').filter(Boolean).at(-1) === deployment.pathPrefix),
      'Prefixed GitLab Pages deployment requires a public URL ending with its path prefix',
    ),
  z.strictObject({
    ...environmentFields,
    target: z.literal('cloudflare-pages'),
    project: z.string().regex(cloudflareProjectNamePattern, 'Invalid Cloudflare deployment project').max(58),
    url: deploymentUrlSchema,
  }),
]);
export type DeploymentEnvironment = z.infer<typeof deploymentEnvironmentSchema>;
export const deploymentPlanSchema = z.array(deploymentEnvironmentSchema).superRefine((deployments, context) => {
  const names = new Set<string>();
  const branches = new Set<string>();
  const destinations = new Set<string>();
  for (const deployment of deployments) {
    const destination =
      deployment.target === 'cloudflare-pages'
        ? `cloudflare:${deployment.project}`
        : deployment.target === 'gitlab-pages'
          ? `gitlab:${deployment.pathPrefix ?? ''}`
          : 'github-pages';
    if (names.has(deployment.name) || branches.has(deployment.sourceBranch) || destinations.has(destination))
      context.addIssue({ code: 'custom', message: 'Deployment names, branches and destinations must be unique' });
    names.add(deployment.name);
    branches.add(deployment.sourceBranch);
    destinations.add(destination);
    if (
      deployment.url &&
      deployment.smokeHeaders &&
      Object.keys(deployment.smokeHeaders).length &&
      !deployment.url.toLowerCase().startsWith('https:')
    )
      context.addIssue({ code: 'custom', message: 'Smoke headers require an HTTPS deployment URL' });
    if (deployments.length > 1 && !deployment.url)
      context.addIssue({ code: 'custom', message: 'Multiple deployments require explicit public URLs' });
  }
});

export function productionDeployment(deployments: DeploymentEnvironment[]) {
  return (
    deployments.find(({ name }) => name === 'production') ??
    deployments.find(({ sourceBranch }) => sourceBranch === 'main')
  );
}

export function resolveDeployments(input: unknown[] | undefined, primary: 'github' | 'gitlab' | undefined) {
  if (input === undefined)
    input = primary ? [{ name: 'production', sourceBranch: 'main', target: `${primary}-pages` }] : [];
  const result = deploymentPlanSchema.safeParse(input);
  if (!result.success)
    throw new Error(`Invalid deployment: ${result.error.issues.map((issue) => issue.message).join('; ')}`);
  if (
    result.data.length &&
    (!primary ||
      result.data.some(
        (deployment) => deployment.target !== 'cloudflare-pages' && deployment.target !== `${primary}-pages`,
      ))
  )
    throw new Error('Deployment target requires the matching primary CI provider');
  if (primary === 'github') {
    const branches = new Set(['main', ...result.data.map(({ sourceBranch }) => sourceBranch)]);
    if (new Set([...branches].map((branch) => branch.toLowerCase())).size !== branches.size)
      throw new Error('Invalid deployment: GitHub compares branches ignoring case, including main');
  }
  if (
    primary === 'gitlab' &&
    result.data.some(({ smokeHeaders }) =>
      Object.values(smokeHeaders ?? {}).some((name) => name.toUpperCase().startsWith('CI_')),
    )
  )
    throw new Error('Invalid deployment: GitLab reserves CI_ variables for predefined values');
  const production = productionDeployment(result.data);
  if (result.data.some((deployment) => deployment.syncBranch)) {
    if (primary !== 'github') throw new Error('Deployment syncBranch requires GitHub as primary CI');
    if (!production || production.syncBranch)
      throw new Error('Deployment syncBranch requires a separate production deployment');
  }
  return result.data.map((deployment) => ({
    ...deployment,
    indexable: deployment.indexable ?? deployment === production,
    cms: deployment.cms ?? deployment === production,
  }));
}

export type ResolvedDeployment = ReturnType<typeof resolveDeployments>[number];

export function deploymentPackageId(deployment: ResolvedDeployment) {
  return `package-${deployment.name}`;
}

export function deploymentBuildVariables(deployment: ResolvedDeployment) {
  if (deployment.indexable && deployment.cms) return undefined;
  return {
    FORGE_INDEXABLE: String(deployment.indexable),
    FORGE_CMS: String(deployment.cms),
    ...(deployment.url ? { PUBLIC_SITE_URL: deployment.url } : {}),
  };
}

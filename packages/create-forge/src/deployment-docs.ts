import { posix } from 'node:path';

import { stringify } from 'yaml';

import { productionDeployment, resolveDeployments } from './ci/deployment.ts';
import {
  generationOptionsSchema,
  githubRenewal,
  workflowPath,
  type CiGenerationOptions,
} from './ci/generation-options.ts';
import { dependencyGraphGuide, usesGithubActions } from './github-setup.ts';

export const deploymentGuidePlaceholder = '<!-- Forge inserts the selected deployment plan here during bootstrap. -->';

export function createDeploymentGuide(input: CiGenerationOptions): string {
  const config = generationOptionsSchema.parse(input);
  const deployments = resolveDeployments(config.deployments, config.primary);
  const providerName = config.primary === 'github' ? 'GitHub Actions' : 'GitLab CI';
  const sections: string[] = [];
  const link = (path: string) => posix.join(config.repositoryRoot, path);
  if (usesGithubActions(config.providers))
    sections.push(`[GitHub project workflow](${link(workflowPath('project', config))})`);
  if (config.providers.includes('gitlab'))
    sections.push(`[GitLab pipeline](${link(config.prefix ? `.gitlab/ci/${config.prefix}.yml` : '.gitlab-ci.yml')})`);
  sections.push('');
  if (usesGithubActions(config.providers))
    sections.push(...dependencyGraphGuide(link(workflowPath('security', config))), '');
  const renewal = githubRenewal(config, deployments);
  const addRenewalInstructions = () => {
    if (!config.renewSecurityTxt) return;
    sections.push('', '### Rolling security.txt renewal', '');
    if (renewal) {
      sections.push(
        `The project workflow rebuilds, deploys, and runs smoke checks monthly (\`${renewal.cron}\` UTC).`,
        `GitHub runs scheduled workflows on the repository default branch. Keep it set to \`${renewal.deployment.sourceBranch}\`,`,
        'the configured production source branch, and retain your deployment protections.',
        'Check that monthly runs deploy successfully and the public file has a fresh expiration.',
      );
    } else if (config.primary === 'gitlab' && deployments.length) {
      sections.push(
        'Create a [monthly GitLab pipeline schedule](https://docs.gitlab.com/ci/pipelines/schedules/)',
        'on your protected production source branch with a dedicated variable such as',
        '`RENEW_SECURITY_TXT=true`. Add a rule to both the production deploy and smoke jobs',
        'matching that branch, the `schedule` pipeline source, and the variable. Omit',
        '`changes` from that rule so a run with no new commits still publishes.',
        'For a child pipeline, configure its parent trigger to run on that schedule and',
        'forward the marker. Match `parent_pipeline` in the child renewal rules.',
        'Verify that the scheduled run rebuilds, deploys, and refreshes the public file.',
      );
    } else {
      sections.push(
        'Schedule a monthly production build and deployment in your publishing workflow.',
        'Build from the protected production branch, publish the fresh output including',
        '`dist/.well-known/`, and verify the public HTTPS file has a fresh expiration.',
      );
    }
  };
  sections.push(
    'Edit [site-urls.json](site-urls.json) to change a public HTTPS address, including its base path.',
    'Set `FORGE_DEPLOYMENT` to a map key locally. The default is `production`, then the first key',
    '(Forge places the environment on `main` first). `PUBLIC_SITE_URL` overrides a valid selection.',
    'Only a single native Pages site can leave the address empty for discovery. Set it explicitly',
    'if the provider cannot supply the address before the build.',
    '',
  );
  if (!deployments.length) {
    sections.push('No deployment jobs are enabled. These pipelines validate the project only.');
    addRenewalInstructions();
    return sections.join('\n');
  }
  sections.push(
    '### Your environments',
    '',
    `Deployment is owned by ${providerName}. The secondary CI does not publish this site.`,
    '',
    'This is a record of the bootstrap choices, not configuration that Forge reads later.',
    'Edit the linked YAML and update this guide when changing branches or targets.',
    '',
    '```yaml',
    stringify(
      deployments.map(({ url: _url, ...deployment }) =>
        config.deployments === undefined
          ? {
              ...deployment,
              name: `${config.primary}-pages`,
              ...(config.primary === 'gitlab' ? { sourceBranch: '$CI_DEFAULT_BRANCH' } : {}),
            }
          : deployment,
      ),
    ).trimEnd(),
    '```',
    '',
    'Pushes to a configured source branch validate its build before deployment. Pull/merge',
    'requests validate without deploying. CI runs browser and Lighthouse checks on a',
    'production-like build. When either flag is false, CI builds and validates a',
    'separate deployment artifact. Deployment requires all applicable checks to pass.',
    '',
    'Check the resolved canonical URL in [Astro configuration](astro.config.ts) before publishing.',
    '',
    'Explicit public URLs must already point to their deployment destinations. Configure',
    'custom domains and DNS with the hosting provider before relying on smoke checks.',
  );
  const production = productionDeployment(deployments);
  sections.push(
    '',
    '### Deployment safeguards',
    '',
    !config.deployments
      ? 'The default Pages deployment uses production settings.'
      : production
        ? `Production is \`${production.name}\` on \`${production.sourceBranch}\`.`
        : 'No production deployment was selected.',
    'For explicit plans Forge selects the environment named `production` first, then the one on `main`.',
    'Only that environment defaults to `indexable: true` and `cms: true`. All others',
    'default to false for both. Override either independently in the deployment plan.',
    '',
    'With indexing off, pages use `noindex, nofollow`, robots.txt disallows crawling,',
    'and builds omit sitemaps and JSON-LD. With CMS off, the default starter omits',
    '`/admin` and its formatter. Enabling CMS on staging still writes to the',
    'configured CMS branch, which may be production. The minimal starter has no CMS.',
    '',
    'For manual upgrades, merge the matching template changes for SEO, admin routing',
    'and build validation. Set `FORGE_INDEXABLE` and `FORGE_CMS` to the quoted strings',
    '`"true"` or `"false"` in the branch build and `validate:build` jobs. Leave them',
    'unset locally and on pull or merge requests for production behavior. See the',
    '[manual upgrade guide](https://github.com/rm-industries/forge/blob/main/docs/upgrades.md#add-deployment-safeguards).',
    '',
    '### Access gates',
    '',
    'Use a separate access gate for private sites. For Cloudflare Access, authorize a',
    'service token and map header names to secret names in `smokeHeaders`, for example',
    '',
    '```json',
    '{ "CF-Access-Client-Id": "CF_ACCESS_ID", "CF-Access-Client-Secret": "CF_ACCESS_SECRET" }',
    '```',
    '',
    config.primary === 'github'
      ? 'Store values only in GitHub environment secrets restricted to the deployment branch.\nUse unique names. If an environment secret is missing, GitHub can fall back to a\nrepository or organization secret with the same name.'
      : 'Use masked, protected, environment-scoped GitLab variables and protect the source branch.\nChoose unique names outside the `CI_` namespace and scope each to the exact environment.',
    'For each protected environment, also set `SMOKE_TRUSTED_ORIGIN` alongside those',
    'secrets to the approved HTTPS origin (scheme, host and optional port, no path).',
    'Never set it at repository or organization level or derive it from the site URL.',
    'Verify ownership and update this setting separately before moving hosts or ports.',
    'Path changes need no new approval. Public checks need no trust setting.',
    'Use the final HTTPS URL. Keep values out of YAML, logs and artifacts.',
    '',
    '### Promotion and sync',
    '',
    'Review staging changes and promote staging into production with a merge commit.',
    'Never squash or rebase. Merge production fixes back into staging to preserve history.',
  );
  if (deployments.some(({ syncBranch }) => syncBranch))
    sections.push(
      '',
      `Allow Actions to create pull requests. On production pushes the [sync workflow](${link(workflowPath('sync', config))})`,
      'opens or reuses a pull request into each `syncBranch` target that lacks the production tip.',
      'Resolve conflicts manually. The workflow never merges or force-pushes.',
    );
  if (config.primary === 'gitlab')
    sections.push('GitLab has no generated sync job. Open a manual merge request for production fixes.');
  if (deployments.some((deployment) => deployment.target === 'github-pages'))
    sections.push(
      '',
      '### GitHub Pages setup',
      '',
      'Select GitHub Actions as the Pages publishing source in repository settings.',
      'Configure the named deployment environment with source-branch restrictions and any',
      'required reviewers. Publishing uses the workflow token; no separate API secret is needed.',
      'A repository supports one GitHub Pages destination. See [the Pages guide](docs/github-pages.md)',
      'for project paths, custom domains and troubleshooting.',
    );
  if (deployments.some((deployment) => deployment.target === 'gitlab-pages')) {
    sections.push(
      '',
      '### GitLab Pages setup',
      '',
      'The build uses `CI_PAGES_URL` only for a single unprefixed site with an empty address.',
      'Keep each prefixed URL ending in its `path_prefix`. The deploying job reports the',
      'build address through `deployment.env` for the environment link and smoke check.',
      '',
      'Enable Pages for the GitLab project and confirm its actual URL, including the project',
      'path when applicable. Native Pages publishing requires no separate API token. Protect',
      'deployment source branches and use deployment environment protection where available.',
    );
    if (deployments.some((deployment) => deployment.target === 'gitlab-pages' && deployment.pathPrefix))
      sections.push(
        '',
        'To check the URL locally, set `FORGE_DEPLOYMENT` to the deployment name and',
        '`FORGE_PATH_PREFIX` to its GitLab `path_prefix`, then run `node scripts/site-url.ts`.',
        '',
        'Prefixed Pages requires Premium or Ultimate and an available parallel deployment slot.',
        'The generated Pages expiry is `never`, keeping these environments persistent. Avoid',
        'prefixes that shadow routes in the root site. Standard unprefixed Pages does not require',
        'this paid capability. See [GitLab parallel Pages](https://docs.gitlab.com/user/project/pages/parallel_deployments/).',
      );
  }
  const cloudflare = deployments.filter((deployment) => deployment.target === 'cloudflare-pages');
  if (cloudflare.length)
    sections.push(
      '',
      '### Cloudflare Pages setup',
      '',
      `Before pushing a deployment branch or merging to main, send this list to the hosting team. Primary CI is ${providerName}.`,
      '',
      ...cloudflare.map(
        ({ name, project, sourceBranch }) =>
          `- Environment \`${name}\` uses project \`${project}\` with production branch \`${sourceBranch}\`.`,
      ),
      '',
      'Complete these steps for each environment. Forge does not provision infrastructure.',
      '',
      '1. Create a separate Direct Upload project with the exact name and production branch above.',
      '   You cannot switch it to Git integration later. That requires a new project.',
      '2. Confirm the public URL and base path. Attach any custom domain in Pages and configure DNS',
      '   before smoke checks. For private sites, enable the access gate before publishing.',
      '3. Set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` with Pages Edit scoped to that account.',
      config.primary === 'github'
        ? '   Use GitHub environment secrets and restrict each environment to its source branch.'
        : '   Use masked, protected GitLab variables scoped to the exact environment and protect its source branch.',
      '   Keep credentials out of validation jobs, pull and merge requests, logs and this guide.',
      '4. For protected smoke checks, authorize a separate service token and configure the headers',
      '   and `SMOKE_TRUSTED_ORIGIN` under [Access gates](#access-gates). Never send the Pages token.',
      '5. Before the first push, verify project mode, branch, credentials and domain readiness with',
      '   the hosting team. Push to the listed branch and confirm CI deployed that commit to the',
      '   intended project and environment. Open the public address, inspect canonical links and',
      '   confirm the smoke job passed before promotion.',
      '',
      'For existing sites, apply this checklist to your current jobs and settings.',
      'See [manual adoption and optional organization migration](https://github.com/rm-industries/forge/blob/main/docs/deployment.md#cloudflare-readiness).',
      '',
      'Wrangler lives in the site development dependencies and lockfile. Dependabot updates',
      'that dependency. Bootstrap resolves its lockfile through npm even with `--no-install`.',
      'Deploy jobs install locked dependencies with lifecycle scripts disabled and publish the',
      'validated artifact without rebuilding. Retained source Functions/config are not uploaded.',
      'See [Cloudflare Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/).',
    );
  addRenewalInstructions();
  sections.push(
    '',
    '### Switching primary CI',
    '',
    "Keep only one authoritative deployment path. Enable the selected provider's native",
    "deployment conditions and disable the previous provider's conditions for every environment.",
    'Move environment credentials and branch restrictions before pushing a deployment branch.',
    'Native Pages also requires its matching CI provider; selecting another CI requires changing',
    'the hosting target. Cloudflare Pages can publish from either CI.',
  );
  return sections.join('\n');
}

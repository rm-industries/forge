import {
  cloudflareDeployCommand,
  cloudflareProjectCheckCommand,
  installCloudflareTool,
  verifyCloudflareArtifact,
} from './cloudflare.ts';
import {
  deploymentBuildVariables,
  deploymentPackageId,
  productionDeployment,
  resolveDeployments,
  type ResolvedDeployment,
} from './deployment.ts';
import { githubRenewal, shellQuote, type CiGenerationOptions } from './generation-options.ts';
import { createGithubExtras } from './github-extra.ts';
import { planSchema, siteWork, type WorkPlan } from './model.ts';
import {
  githubJobSchema,
  githubWorkflowSchema,
  type GithubJob,
  type GithubStep,
  type GithubWorkflow,
} from './schema.ts';
import { smokeEnvironment } from './smoke.ts';

export type ActionResolver = (action: string) => { ref: string; version?: string };
const githubBranchFilterSpecialCharacterPattern = /[!+\\]/g;
const onMain = "github.event_name == 'push' && github.ref == 'refs/heads/main'";

export function createGithubWorkflows(config: CiGenerationOptions, pins: ActionResolver, plan: WorkPlan = siteWork) {
  const deployments = resolveDeployments(config.deployments, config.primary);
  const workflows = renderGithubWorkflows(
    config,
    pins,
    planSchema.parse(plan),
    deployments,
    githubRenewal(config, deployments),
  );
  const jobs = workflows.project.jobs;
  const select = jobs.select!;
  const fallback = productionDeployment(deployments) ?? deployments[0];
  const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
  const selection = deployments
    .filter((item) => item !== fallback)
    .map((item) => `(github.base_ref || github.ref_name) == ${quote(item.sourceBranch)} && ${quote(item.name)}`);
  selection.push(quote(fallback?.name ?? 'production'));
  const prefixes = deployments.flatMap((item) =>
    item.target === 'gitlab-pages' && item.pathPrefix
      ? [
          `if [[ "$FORGE_DEPLOYMENT" == ${shellQuote(item.name)} ]]; then export FORGE_PATH_PREFIX=${shellQuote(item.pathPrefix)}; fi\n`,
        ]
      : [],
  );
  const native = deployments.length === 1 && fallback?.target !== 'cloudflare-pages';
  const discover = native && fallback?.target === 'github-pages';
  if (discover) {
    select.permissions.pages = 'read';
    select.steps.push({
      id: 'pages',
      name: 'Look up GitHub Pages address',
      if: "steps.impact.outputs.affected == 'true'",
      env: { GH_TOKEN: '${{ github.token }}' },
      run: `if ! jq -e 'length == 1 and first(.[]) == ""' site-urls.json >/dev/null; then exit 0; fi
url=$(gh api "repos/$GITHUB_REPOSITORY/pages" --jq '.html_url // empty' || true)
echo "url=$url" >> "$GITHUB_OUTPUT"`,
    });
  }
  select.steps.push({
    id: 'site',
    if: "steps.impact.outputs.affected == 'true'",
    env: {
      FORGE_DEPLOYMENT: '${{ ' + selection.join(' || ') + ' }}',
      ...(discover && { FORGE_PAGES_URL: '${{ steps.pages.outputs.url }}' }),
      PUBLISHING: discover ? '${{ ' + jobs.deploy!.if + ' }}' : String(!native),
    },
    run: `${prefixes.join('')}if [[ "$PUBLISHING" == true || -n "$FORGE_PAGES_URL" ]]; then
  url=$(node scripts/site-url.ts)
else
  url=$(node --input-type=module -e 'import { publicSiteUrl } from "./scripts/site-url.ts"; console.log(publicSiteUrl().href)')
fi
echo "url=$url" >> "$GITHUB_OUTPUT"`,
  });
  select.outputs!['site-url'] = '${{ steps.site.outputs.url }}';
  for (const id of Object.keys(plan)) {
    const job = jobs[id]!;
    job.env = { ...job.env, PUBLIC_SITE_URL: '${{ needs.select.outputs.site-url }}' };
  }
  jobs.build!.outputs = { 'site-url': '${{ needs.select.outputs.site-url }}' };
  for (const deployment of deployments) {
    const job = jobs[deploymentPackageId(deployment)];
    if (job) job.env!.PUBLIC_SITE_URL = '${{ needs.build.outputs.site-url }}';
  }
  const targets = deployments.filter(({ syncBranch }) => syncBranch).map(({ sourceBranch }) => sourceBranch);
  if (!targets.length) return workflows;
  const branch = productionDeployment(deployments)!.sourceBranch;
  const sync = githubWorkflowSchema.parse({
    name: `${config.prefix ? `${config.prefix}: ` : ''}Sync production`,
    on: { push: { branches: [branch.replace(githubBranchFilterSpecialCharacterPattern, '\\$&')] } },
    permissions: {},
    concurrency: { group: '${{ github.workflow_ref }}', 'cancel-in-progress': false },
    jobs: {
      sync: {
        if: '${{ !github.event.deleted }}',
        'runs-on': 'ubuntu-latest',
        'timeout-minutes': 5,
        permissions: { contents: 'read', 'pull-requests': 'write' },
        strategy: { 'fail-fast': false, matrix: { target: targets } },
        steps: [
          {
            name: 'Open a sync pull request if needed',
            env: { GH_TOKEN: '${{ github.token }}', TARGET: '${{ matrix.target }}' },
            shell: 'bash',
            run: `repo="repos/$GITHUB_REPOSITORY"
refs=$(jq -nr '($ENV.TARGET | @uri) + "..." + ($ENV.GITHUB_REF_NAME | @uri)')
ahead=$(gh api "$repo/compare/$refs" --jq '.ahead_by')
if [[ "$ahead" == 0 ]]; then exit 0; fi

# An open pull request already tracks new commits on its head branch.
open=$(gh api "$repo/pulls" --method GET -f state=open -f base="$TARGET" -f head="$GITHUB_REPOSITORY_OWNER:$GITHUB_REF_NAME" --jq 'length')
if [[ "$open" != 0 ]]; then exit 0; fi

gh api "$repo/pulls" --method POST -f base="$TARGET" -f head="$GITHUB_REF_NAME" -f title="Sync $GITHUB_REF_NAME into $TARGET" --jq '.html_url'`,
          },
        ],
      },
    },
  });
  return { ...workflows, sync };
}

function renderGithubWorkflows(
  config: CiGenerationOptions,
  pins: ActionResolver,
  plan: WorkPlan,
  deployments: ResolvedDeployment[],
  renewal: ReturnType<typeof githubRenewal>,
): { project: GithubWorkflow; automation: GithubWorkflow; security: GithubWorkflow } {
  const schedule = [{ cron: `${config.automationMinute} 6 * * 2` }, ...(renewal ? [{ cron: renewal.cron }] : [])];
  if (deployments.length > 1) {
    const result = renderGithubWorkflows(config, pins, plan, [deployments[0]!], renewal);
    const project = result.project;
    project.on.schedule = schedule;
    delete project.jobs.deploy;
    delete project.jobs['smoke-deployed'];
    const branchFilter = [...new Set(['main', ...deployments.map((item) => item.sourceBranch)])].map((branch) =>
      branch.replace(githubBranchFilterSpecialCharacterPattern, '\\$&'),
    );
    for (const workflow of Object.values(result)) {
      if (workflow.on.push) workflow.on.push.branches = branchFilter;
      if (workflow.on.pull_request) workflow.on.pull_request.branches = branchFilter;
    }
    for (const id of Object.keys(plan)) {
      const job = project.jobs[id]!;
      for (const step of job.steps)
        if ('uses' in step && step.uses.startsWith('actions/setup-node@')) {
          delete step.with?.cache;
          delete step.with?.['cache-dependency-path'];
          step.with = { ...step.with, 'package-manager-cache': false };
        }
    }
    for (const deployment of deployments) {
      const rendered = renderGithubWorkflows(config, pins, plan, [deployment], renewal).project;
      const packageId = deploymentPackageId(deployment);
      if (rendered.jobs[packageId]) project.jobs[packageId] = rendered.jobs[packageId];
      if (rendered.jobs.deploy) {
        project.jobs[`deploy-${deployment.name}`] = rendered.jobs.deploy;
        const smoke = rendered.jobs['smoke-deployed']!;
        smoke.needs = [`deploy-${deployment.name}`];
        for (const step of smoke.steps)
          if (step.env?.DEPLOYMENT_URL)
            step.env.DEPLOYMENT_URL = `\${{ needs.deploy-${deployment.name}.outputs.page-url }}`;
        project.jobs[`smoke-${deployment.name}`] = smoke;
      }
      if (deployment.target === 'github-pages' && deployments[0]!.target !== 'github-pages') {
        const upload = rendered.jobs.build!.steps.find(
          (step) => 'uses' in step && step.uses.startsWith('actions/upload-pages-artifact@'),
        );
        if (upload) project.jobs.build!.steps.push(upload);
      }
    }
    result.project = githubWorkflowSchema.parse(project);
    return result;
  }
  const [deployment] = deployments;
  const nativePages = config.deployments === undefined || deployment?.target === 'github-pages';
  const branchCondition = deployment
    ? `github.ref == 'refs/heads/${deployment.sourceBranch.replaceAll("'", "''")}'`
    : '';
  const deployCondition =
    renewal && renewal.deployment === deployment
      ? `${branchCondition} && (github.event_name == 'push' || (github.event_name == 'schedule' && github.event.schedule == '${renewal.cron}'))`
      : deployment
        ? `github.event_name == 'push' && ${branchCondition}`
        : onMain;
  const githubExtras = createGithubExtras(pins);
  const validationBranches = [...new Set(['main', ...(deployment ? [deployment.sourceBranch] : [])])].map((branch) =>
    branch.replace(githubBranchFilterSpecialCharacterPattern, '\\$&'),
  );
  const path = (value: string) => `${config.directory}/${value}`;
  const checkout: GithubStep = { uses: pins('actions/checkout').ref, with: { 'persist-credentials': false } };
  const setup = (node: string): GithubStep[] => [
    checkout,
    {
      uses: pins('actions/setup-node').ref,
      with: {
        'node-version': node,
        // Additional deployment branches need independent installs rather than shared publishing caches.
        ...(deployment && (deployment.target === 'cloudflare-pages' || deployment.sourceBranch !== 'main')
          ? { 'package-manager-cache': false }
          : { cache: 'npm', 'cache-dependency-path': path('package-lock.json') }),
      },
    },
    { run: 'npm ci' },
  ];
  const artifact = (paths: string[], name: string): GithubStep => ({
    uses: pins('actions/upload-artifact').ref,
    if: 'always()',
    with: {
      name,
      path: paths.map(path).join('\n'),
      'include-hidden-files': true,
      'if-no-files-found': paths.some((path) => ['coverage', '.lighthouseci'].includes(path)) ? 'error' : 'ignore',
      'retention-days': 7,
    },
  });
  const jobs: Record<string, GithubJob> = {
    select: {
      name: 'Select site checks',
      'runs-on': 'ubuntu-latest',
      permissions: { contents: 'read' },
      outputs: { affected: '${{ steps.impact.outputs.affected }}' },
      steps: [
        { ...checkout, with: { ...checkout.with, 'fetch-depth': 0 } },
        {
          uses: pins('actions/setup-node').ref,
          with: { 'node-version': config.nodeVersion, 'package-manager-cache': false },
        },
        {
          id: 'impact',
          'working-directory': '.',
          env: {
            BASE_SHA: '${{ github.event.pull_request.base.sha || github.event.before }}',
            EVENT_NAME: '${{ github.event_name }}',
          },
          run: `node <<'NODE'
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const directory = ${JSON.stringify(config.directory)};
const base = process.env.BASE_SHA;
let affected = true;
if (!['schedule', 'workflow_dispatch'].includes(process.env.EVENT_NAME) && /^[a-f0-9]{40}$/u.test(base ?? '') && !/^0+$/u.test(base)) {
  const paths = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD'], { encoding: 'utf8' }).split('\\0').filter(Boolean);
  affected = paths.some((path) => directory === '.' || path.startsWith(directory + '/') || !path.includes('/') || path.startsWith('.') || ['scripts/', 'config/', 'packages/'].some((prefix) => path.startsWith(prefix)));
}
appendFileSync(process.env.GITHUB_OUTPUT, 'affected=' + affected + '\\n');
NODE`,
        },
      ],
    },
  };
  for (const [id, work] of Object.entries(plan)) {
    const steps = setup(config.nodeVersion);
    if (work.browsers.length)
      steps.push({
        run:
          id === 'browser-tests'
            ? `if [ "$FULL_BROWSERS" = "true" ]; then npx playwright install --with-deps ${work.browsers.join(' ')}; else npx playwright install --with-deps chromium; fi`
            : `npx playwright install --with-deps ${work.browsers.join(' ')}`,
      });
    for (const need of work.needs) {
      for (const output of plan[need]!.artifacts)
        steps.push({
          uses: pins('actions/download-artifact').ref,
          with: { name: `${need}-${output.replaceAll('/', '-')}`, path: path(output) },
        });
    }
    steps.push(
      ...work.commands.map((run) => ({
        run:
          id === 'lint-code'
            ? `${run} -- --format github`
            : id === 'browser-tests'
              ? `if [ "$FULL_BROWSERS" = "true" ]; then ${run}; else ${run} -- --project=chromium; fi`
              : run,
      })),
    );
    for (const output of work.artifacts) {
      const upload = artifact([output], `${id}-${output.replaceAll('/', '-')}`);
      if (id === 'build' && 'uses' in upload) {
        delete upload.if;
        upload.with!['if-no-files-found'] = 'error';
      }
      steps.push(upload);
    }
    jobs[id] = githubJobSchema.parse({
      name: work.name,
      'runs-on': 'ubuntu-latest',
      permissions: { contents: 'read' },
      needs: ['select', ...work.needs],
      if: `needs.select.outputs.affected == 'true'${id === 'lighthouse' ? " && github.event_name != 'pull_request'" : ''}`,
      ...(id === 'browser-tests'
        ? {
            env: {
              FULL_BROWSERS: "${{ github.event_name == 'schedule' || github.event_name == 'workflow_dispatch' }}",
            },
          }
        : {}),
      steps,
    });
  }
  jobs.validation = githubJobSchema.parse({
    name: 'Validation',
    'runs-on': 'ubuntu-latest',
    permissions: {},
    needs: ['select', ...Object.keys(plan)],
    if: 'always()',
    steps: [
      {
        'working-directory': '.',
        env: { NEEDS_JSON: '${{ toJSON(needs) }}', EVENT_NAME: '${{ github.event_name }}' },
        run: `node <<'NODE'
const needs = JSON.parse(process.env.NEEDS_JSON);
if (needs.select.result !== 'success' || !['true', 'false'].includes(needs.select.outputs.affected)) process.exit(1);
for (const id of ${JSON.stringify(Object.keys(plan))}) {
  const expected = needs.select.outputs.affected === 'false' || (id === 'lighthouse' && process.env.EVENT_NAME === 'pull_request') ? 'skipped' : 'success';
  if (needs[id].result !== expected) process.exit(1);
}
console.log(needs.select.outputs.affected === 'true' ? 'Required site checks passed.' : 'No site inputs changed.');
NODE`,
      },
    ],
  });
  // Deployment consumes this run's artifacts and never executes fork-controlled code with Pages credentials.
  const variables = deployment && config.primary === 'github' && deploymentBuildVariables(deployment);
  const packageId = variables ? deploymentPackageId(deployment!) : 'build';
  const deployNeeds = Object.keys(plan);
  if (variables) {
    deployNeeds.push(packageId);
    const steps: GithubStep[] = [
      ...setup(config.nodeVersion),
      { run: 'npm run build' },
      { run: 'npm run validate:build' },
    ];
    if (!nativePages) {
      const upload = artifact(['dist'], `${packageId}-dist`);
      delete upload.if;
      if ('uses' in upload) upload.with!['if-no-files-found'] = 'error';
      steps.push(upload);
    }
    jobs[packageId] = {
      name: `Build and validate ${deployment!.name}`,
      'runs-on': 'ubuntu-latest',
      permissions: { contents: 'read' },
      if: deployCondition,
      needs: ['build'],
      env: variables,
      steps,
    };
  }
  if (nativePages)
    jobs[packageId]!.steps.push({
      uses: pins('actions/upload-pages-artifact').ref,
      if: config.primary === 'github' && deployment ? deployCondition : false,
      with: {
        path: path('dist'),
        ...(config.includeSecurityTxt || config.renewSecurityTxt ? { 'include-hidden-files': true } : {}),
      },
    });
  for (const [id, extra] of Object.entries(nativePages ? githubExtras.pages : {})) {
    const job = structuredClone(extra);
    if (id === 'deploy') job.needs = deployNeeds;
    job.if = config.primary === 'github' && deployment ? deployCondition : false;
    if (id === 'deploy' && config.deployments !== undefined && deployment) job.environment!.name = deployment.name;
    for (const step of job.steps) {
      if ('with' in step && step.with && typeof step.with.path === 'string')
        step.with.path = step.with.path.split('\n').filter(Boolean).map(path).join('\n');
    }
    if (id === 'smoke-deployed') job.steps = [...setup(config.nodeVersion), ...job.steps];
    jobs[id] = githubJobSchema.parse(job);
  }
  if (deployment?.target === 'cloudflare-pages') {
    const enabled = config.primary === 'github' ? deployCondition : false;
    jobs.deploy = githubJobSchema.parse({
      name: 'Deploy Cloudflare Pages',
      needs: deployNeeds,
      if: enabled,
      'runs-on': 'ubuntu-latest',
      permissions: { contents: 'read' },
      environment: { name: deployment.name, url: '${{ needs.build.outputs.site-url }}' },
      outputs: { 'page-url': '${{ needs.build.outputs.site-url }}' },
      steps: [
        checkout,
        {
          uses: pins('actions/setup-node').ref,
          with: { 'node-version': config.nodeVersion, 'package-manager-cache': false },
        },
        { uses: pins('actions/download-artifact').ref, with: { name: `${packageId}-dist`, path: path('dist') } },
        { name: 'Verify validated artifact', run: verifyCloudflareArtifact },
        { name: 'Install locked project dependencies', run: installCloudflareTool },
        {
          name: 'Verify existing Cloudflare project',
          env: {
            CLOUDFLARE_ACCOUNT_ID: '${{ secrets.CLOUDFLARE_ACCOUNT_ID }}',
            CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
          },
          run: cloudflareProjectCheckCommand(deployment),
        },
        {
          name: 'Deploy Cloudflare Pages',
          env: {
            CLOUDFLARE_ACCOUNT_ID: '${{ secrets.CLOUDFLARE_ACCOUNT_ID }}',
            CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
            WRANGLER_SEND_METRICS: 'false',
          },
          run: cloudflareDeployCommand(deployment),
        },
      ],
    });
    const smoke = structuredClone(githubExtras.pages['smoke-deployed']!);
    smoke.if = enabled;
    smoke.steps = [...setup(config.nodeVersion), ...smoke.steps];
    for (const step of smoke.steps) {
      if ('with' in step && typeof step.with?.path === 'string')
        step.with.path = step.with.path.split('\n').filter(Boolean).map(path).join('\n');
    }
    jobs['smoke-deployed'] = githubJobSchema.parse(smoke);
  }
  const smoke = jobs['smoke-deployed'];
  if (smoke && deployment?.smokeHeaders && Object.keys(deployment.smokeHeaders).length) {
    smoke.environment = { name: deployment.name };
    smoke.steps = smoke.steps.filter((step) => !('uses' in step && step.uses.startsWith('actions/upload-artifact@')));
    for (const step of smoke.steps)
      if (step.env?.DEPLOYMENT_URL) Object.assign(step.env, smokeEnvironment(deployment.smokeHeaders, 'github'));
  }
  const base = (name: string): Omit<GithubWorkflow, 'jobs'> => ({
    name: `${config.prefix ? `${config.prefix}: ` : ''}${name}`,
    on: {
      push: { branches: validationBranches },
      pull_request: { branches: validationBranches },
    },
    permissions: {},
    concurrency: {
      group: '${{ github.workflow_ref }}-${{ github.ref }}',
      'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
    },
  });
  const project = githubWorkflowSchema.parse({
    ...base('Project Continuous Integration'),
    on: {
      ...base('Project Continuous Integration').on,
      schedule,
      workflow_dispatch: null,
    },
    defaults: { run: { shell: 'bash', 'working-directory': config.directory } },
    jobs,
  });
  const auxiliary = (kind: 'security' | 'automation', name: string, minute: number) => {
    const definition = structuredClone(githubExtras[kind]);
    const trigger = {
      branches: ['main'],
      ...(kind === 'automation' ? { paths: ['.github/**'] } : {}),
    };
    return githubWorkflowSchema.parse({
      ...base(name),
      on: {
        push: trigger,
        pull_request: trigger,
        schedule: [{ cron: `${minute} 5 * * 1` }],
        ...(kind === 'automation' ? { workflow_dispatch: null } : {}),
      },
      jobs: definition,
    });
  };
  return {
    project,
    security: auxiliary('security', 'Security Analysis', config.securityMinute),
    automation: auxiliary('automation', 'Repository Automation Validation', config.automationMinute),
  };
}

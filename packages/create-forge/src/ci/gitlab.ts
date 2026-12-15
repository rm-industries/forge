import type { z } from 'zod';

import {
  cloudflareDeployCommand,
  cloudflareProjectCheckCommand,
  installCloudflareTool,
  verifyCloudflareArtifact,
} from './cloudflare.ts';
import {
  deploymentBuildVariables,
  deploymentPackageId,
  resolveDeployments,
  type ResolvedDeployment,
} from './deployment.ts';
import { shellQuote, type CiGenerationOptions } from './generation-options.ts';
import { planSchema, siteWork, type WorkPlan } from './model.ts';
import { gitlabJobSchema, gitlabPipelineSchema, type GitlabJob } from './schema.ts';
import { smokeEnvironment } from './smoke.ts';

export function createGitlabPipeline(config: CiGenerationOptions, plan: WorkPlan = siteWork) {
  return renderGitlabPipeline(config, planSchema.parse(plan), resolveDeployments(config.deployments, config.primary));
}

function renderGitlabPipeline(
  config: CiGenerationOptions,
  plan: WorkPlan,
  deployments: ResolvedDeployment[],
): z.infer<typeof gitlabPipelineSchema> {
  if (deployments.length > 1) {
    const result = renderGitlabPipeline(config, plan, [deployments[0]!]);
    delete result.deploy;
    delete result['smoke-deployed'];
    for (const id of Object.keys(plan)) {
      const job = gitlabJobSchema.parse(result[id]);
      job.rules = job.rules!.flatMap((rule) =>
        rule.when === 'never'
          ? [rule]
          : [
              ...deployments.map((deployment) => ({
                ...rule,
                if: `${rule.if ? `(${rule.if}) && ` : ''}($CI_COMMIT_BRANCH == ${JSON.stringify(deployment.sourceBranch)} || $CI_MERGE_REQUEST_TARGET_BRANCH_NAME == ${JSON.stringify(deployment.sourceBranch)})`,
                variables: { PUBLIC_SITE_URL: deployment.url! },
              })),
              { ...rule, variables: { PUBLIC_SITE_URL: deployments[0]!.url! } },
            ],
      );
      result[id] = job;
    }
    for (const deployment of deployments) {
      const rendered = renderGitlabPipeline(config, plan, [deployment]);
      const packageId = deploymentPackageId(deployment);
      if (rendered[packageId]) result[packageId] = rendered[packageId];
      if (rendered.deploy) {
        result[`deploy-${deployment.name}`] = rendered.deploy;
        const smoke = gitlabJobSchema.parse(rendered['smoke-deployed']);
        smoke.needs = [{ job: `deploy-${deployment.name}`, artifacts: false }];
        smoke.variables = { ...smoke.variables, PUBLIC_SITE_URL: deployment.url! };
        result[`smoke-${deployment.name}`] = smoke;
      }
    }
    result.stages = [...new Set([...result.stages, 'deploy', 'smoke'])];
    return gitlabPipelineSchema.parse(result);
  }
  const depth = (id: string): number => Math.max(-1, ...plan[id]!.needs.map(depth)) + 1;
  const workStageNames = ['validate', 'build', 'verify'];
  const stageName = (level: number) => workStageNames[level] ?? `verify-${level - 1}`;
  const stage = (id: string) => stageName(depth(id));
  const changes = {
    paths:
      config.directory === '.'
        ? ['**/*']
        : [`${config.directory}/**/*`, '*', '.*/**/*', 'scripts/**/*', 'config/**/*', 'packages/**/*'],
  };
  const broad =
    '$CI_PIPELINE_SOURCE == "schedule" || $CI_PIPELINE_SOURCE == "web" || $CI_PIPELINE_SOURCE == "parent_pipeline"';
  const selectedRules = [{ if: broad }, { changes }, { when: 'never' as const }];
  const jobs: Record<string, GitlabJob> = {
    unaffected: {
      image: `node:${config.nodeVersion}`,
      stage: 'validate',
      before_script: [],
      rules: [{ if: broad, when: 'never' }, { changes, when: 'never' }, { when: 'on_success' }],
      script: ["echo 'No generated site inputs changed.'"],
    },
  };
  for (const [id, work] of Object.entries(plan)) {
    const reports =
      id === 'unit-tests'
        ? {
            junit: `${config.directory}/test-results/unit.xml`,
            coverage_report: {
              coverage_format: 'cobertura',
              path: `${config.directory}/coverage/cobertura-coverage.xml`,
            },
          }
        : id === 'browser-tests'
          ? { junit: `${config.directory}/test-results/browser.xml` }
          : id === 'lint-code'
            ? { codequality: `${config.directory}/test-results/code-quality.json` }
            : undefined;
    const commands =
      id === 'lint-code'
        ? [
            'mkdir -p test-results',
            `status=0\nnpm run lint:code --silent -- --format gitlab > test-results/code-quality.json || status=$?\nnode --input-type=module -e ${shellQuote(`import { readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; const file = 'test-results/code-quality.json'; const report = JSON.parse(readFileSync(file, 'utf8')); for (const finding of report) finding.location.path = join(${JSON.stringify(config.directory)}, finding.location.path); writeFileSync(file, JSON.stringify(report));`)}\nexit "$status"`,
          ]
        : work.commands;
    jobs[id] = gitlabJobSchema.parse({
      image: `node:${config.nodeVersion}`,
      stage: stage(id),
      // Jobs without rules are excluded from merge requests despite workflow admission.
      rules:
        id === 'lighthouse'
          ? [{ if: '$CI_PIPELINE_SOURCE == "merge_request_event"', when: 'never' }, ...selectedRules]
          : selectedRules,
      needs: work.needs.map((job) => ({ job, artifacts: true })),
      // Node containers run as root; scope Chrome's flag to GitLab Lighthouse jobs.
      ...(id === 'lighthouse'
        ? { variables: { LHCI_COLLECT__SETTINGS__CHROME_FLAGS: '--no-sandbox --disable-dev-shm-usage --disable-gpu' } }
        : {}),
      script: [
        ...(work.browsers.length
          ? [
              id === 'browser-tests'
                ? `if [ "$CI_PIPELINE_SOURCE" = "schedule" ] || [ "$CI_PIPELINE_SOURCE" = "web" ] || [ "$CI_PIPELINE_SOURCE" = "parent_pipeline" ]; then npx playwright install --with-deps ${work.browsers.join(' ')}; else npx playwright install --with-deps chromium; fi`
                : `npx playwright install --with-deps ${work.browsers.join(' ')}`,
            ]
          : []),
        ...(id === 'lighthouse'
          ? [
              `export CHROME_PATH="$(node --input-type=module -e 'import { chromium } from "@playwright/test"; process.stdout.write(chromium.executablePath());')"`,
            ]
          : []),
        ...commands.map((command) =>
          id === 'browser-tests'
            ? `if [ "$CI_PIPELINE_SOURCE" = "schedule" ] || [ "$CI_PIPELINE_SOURCE" = "web" ] || [ "$CI_PIPELINE_SOURCE" = "parent_pipeline" ]; then ${command}; else ${command} -- --project=chromium; fi`
            : command,
        ),
      ],
      ...(work.artifacts.length || reports
        ? {
            artifacts: {
              paths: [...new Set([...work.artifacts, ...(reports ? ['test-results'] : [])])].map(
                (path) => `${config.directory}/${path}`,
              ),
              when: id === 'build' ? 'on_success' : 'always',
              expire_in: '7 days',
              ...(reports ? { reports } : {}),
            },
          }
        : {}),
    });
  }
  const [deployment] = deployments;
  const nativePages = config.deployments === undefined || deployment?.target === 'gitlab-pages';
  const sourceBranch =
    config.deployments === undefined ? '$CI_DEFAULT_BRANCH' : JSON.stringify(deployment?.sourceBranch ?? 'main');
  const deployRules =
    config.primary === 'gitlab' && deployment
      ? [
          {
            if: `$CI_COMMIT_BRANCH == ${sourceBranch} && ($CI_PIPELINE_SOURCE == "push" || $CI_PIPELINE_SOURCE == "parent_pipeline")`,
            changes,
          },
        ]
      : [{ when: 'never' as const }];
  const variables = deployment && config.primary === 'gitlab' && deploymentBuildVariables(deployment);
  const packageId = variables ? deploymentPackageId(deployment!) : 'build';
  const deployNeeds = Object.keys(plan).map((job) => ({ job, artifacts: job === packageId }));
  if (variables) {
    deployNeeds.push({ job: packageId, artifacts: true });
    jobs[packageId] = gitlabJobSchema.parse({
      image: `node:${config.nodeVersion}`,
      stage: stage('validate-build'),
      needs: [{ job: 'build', artifacts: false }],
      rules: deployRules,
      variables,
      script: ['npm run build', 'npm run validate:build'],
      artifacts: { paths: [`${config.directory}/dist`], when: 'on_success', expire_in: '7 days' },
    });
  }
  if (nativePages) {
    jobs.deploy = gitlabJobSchema.parse({
      image: `node:${config.nodeVersion}`,
      stage: 'deploy',
      ...(deployment ? { resource_group: `${deployment.name}-${deployment.target}` } : {}),
      before_script: [],
      needs: deployNeeds,
      script: [`test -f ${shellQuote(`${config.directory}/dist/index.html`)}`],
      rules: deployRules,
      pages: {
        publish: `${config.directory}/dist`,
        ...(deployment?.target === 'gitlab-pages' && deployment.pathPrefix
          ? { path_prefix: deployment.pathPrefix, expire_in: 'never' }
          : {}),
      },
      environment: {
        name: config.deployments === undefined ? 'gitlab-pages' : deployment!.name,
        url: deployment?.url ?? '$CI_PAGES_URL',
      },
      artifacts: { paths: [`${config.directory}/dist`], when: 'on_success', expire_in: '7 days' },
    });
    jobs['smoke-deployed'] = gitlabJobSchema.parse({
      image: `node:${config.nodeVersion}`,
      stage: 'smoke',
      timeout: '10m',
      needs: [{ job: 'deploy', artifacts: false }],
      rules: deployRules,
      ...(deployment?.url ? { variables: { DEPLOYMENT_URL: deployment.url } } : {}),
      script: [
        deployment?.url ? 'test -n "$DEPLOYMENT_URL"' : 'test -n "$CI_PAGES_URL"',
        'npx playwright install --with-deps chromium',
        deployment?.url ? 'npm run test:smoke' : 'DEPLOYMENT_URL="$CI_PAGES_URL" npm run test:smoke',
      ],
      artifacts: {
        paths: [`${config.directory}/playwright-report`, `${config.directory}/test-results`],
        when: 'always',
        expire_in: '7 days',
        reports: { junit: `${config.directory}/test-results/smoke.xml` },
      },
    });
  }
  if (deployment?.target === 'cloudflare-pages') {
    jobs.deploy = gitlabJobSchema.parse({
      image: `node:${config.nodeVersion}`,
      stage: 'deploy',
      resource_group: `${deployment.name}-${deployment.project}`,
      before_script: [`cd ${shellQuote(config.directory)}`],
      needs: deployNeeds,
      rules: deployRules,
      environment: { name: deployment.name, url: deployment.url },
      variables: { WRANGLER_SEND_METRICS: 'false' },
      script: [
        verifyCloudflareArtifact,
        installCloudflareTool,
        cloudflareProjectCheckCommand(deployment),
        cloudflareDeployCommand(deployment),
      ],
    });
    jobs['smoke-deployed'] = gitlabJobSchema.parse({
      image: `node:${config.nodeVersion}`,
      stage: 'smoke',
      timeout: '10m',
      needs: [{ job: 'deploy', artifacts: false }],
      rules: deployRules,
      variables: { DEPLOYMENT_URL: deployment.url },
      script: ['test -n "$DEPLOYMENT_URL"', 'npx playwright install --with-deps chromium', 'npm run test:smoke'],
      artifacts: {
        paths: [`${config.directory}/playwright-report`, `${config.directory}/test-results`],
        when: 'always',
        expire_in: '7 days',
        reports: { junit: `${config.directory}/test-results/smoke.xml` },
      },
    });
  }
  const smoke = jobs['smoke-deployed'];
  if (smoke && deployment?.smokeHeaders && Object.keys(deployment.smokeHeaders).length) {
    smoke.environment = { name: deployment.name, action: 'verify' };
    smoke.variables = { ...smoke.variables, ...smokeEnvironment(deployment.smokeHeaders, 'gitlab') };
    delete smoke.artifacts;
  }
  return gitlabPipelineSchema.parse({
    workflow: {
      rules: [
        { if: '$CI_PIPELINE_SOURCE == "merge_request_event"' },
        { if: '$CI_PIPELINE_SOURCE == "parent_pipeline"' },
        { if: '$CI_COMMIT_BRANCH && $CI_OPEN_MERGE_REQUESTS && $CI_PIPELINE_SOURCE == "push"', when: 'never' },
        { if: '$CI_PIPELINE_SOURCE == "push"' },
        { if: '$CI_PIPELINE_SOURCE == "schedule" || $CI_PIPELINE_SOURCE == "web"' },
      ],
    },
    stages: [...new Set(Object.keys(plan).map(depth))]
      .sort((left, right) => left - right)
      .map(stageName)
      .concat(nativePages || deployment?.target === 'cloudflare-pages' ? ['deploy', 'smoke'] : []),
    default: { interruptible: true, before_script: [`cd ${shellQuote(config.directory)}`, 'npm ci'] },
    ...jobs,
  });
}

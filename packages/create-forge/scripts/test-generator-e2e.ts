import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { parse } from 'yaml';

import { validateInternalLinks } from '../../../scripts/validate-documentation.ts';
import { deriveCiPrefix, workflowPath } from '../src/ci/paths.ts';
import { deriveScheduleMinutes } from '../src/schedule.ts';
import { templateTokenPrefix } from '../src/template-tokens.ts';
import { assertThemeFlagErrors, assertThemeMatrix } from './theme-matrix.ts';

const lineEndingPattern = /\r?\n/u;

type PackResult = { filename: string };
type PackageMetadata = { name?: string };

const execute = promisify(execFile);
const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixtureDirectory = await mkdtemp(join(tmpdir(), 'create-forge-e2e-'));
const suppliedTarball = process.env.FORGE_CLI_TARBALL;

const exists = async (path: string) => {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
};

const runGenerator = async (executable: string, cwd: string, args: string[], environment = process.env) => {
  return execute(executable, args, { cwd, env: environment, maxBuffer: 10 * 1024 * 1024 });
};

async function gitlabBuildUrl(cwd: string, variables: Record<string, string> = {}) {
  const { build } = parse(await readFile(join(cwd, '.gitlab-ci.yml'), 'utf8'));
  const { stdout } = await execute(
    'sh',
    [
      '-ec',
      [
        'npm() { if [ "$*" = "run build" ]; then echo "$PUBLIC_SITE_URL"; fi; }',
        ...build.before_script,
        ...build.script,
      ].join('\n'),
    ],
    { cwd, env: { PATH: process.env.PATH, ...build.variables, ...variables } },
  );
  return stdout.trim();
}

const publisherTypes = { person: 'Person', organization: 'Organization', 'local-business': 'LocalBusiness' };
const jsonLdPattern = /<script type="application\/ld\+json">([^<]+)<\/script>/u;

const assertPublisherBuilds = async (executable: string, installed: string, starter: 'default' | 'minimal') => {
  for (const [kind, type] of Object.entries(publisherTypes)) {
    const directory = join(fixtureDirectory, `publisher-${starter}-${kind}`);
    await runGenerator(executable, fixtureDirectory, [
      directory,
      '--yes',
      '--starter',
      starter,
      '--publisher',
      kind,
      '--no-install',
      '--no-git',
    ]);
    const config = await readFile(join(directory, 'src/config/site.ts'), 'utf8');
    if (!config.includes(`kind: '${kind}'`)) throw new Error(`Wrong publisher config for ${directory}`);
    await symlink(join(installed, 'node_modules'), join(directory, 'node_modules'), 'junction');
    const content = join(directory, 'src/content/publisher.json');
    const telephone = '+1 212 555 0100';
    if (starter === 'default') {
      await writeFile(content, JSON.stringify({ telephone }));
    } else if (await exists(content)) {
      throw new Error('Minimal starter included CMS publisher content.');
    }
    await runGenerator('npm', directory, ['run', 'build']);
    const html = await readFile(join(directory, 'dist/index.html'), 'utf8');
    const json = jsonLdPattern.exec(html)?.[1];
    if (!json) throw new Error(`Missing JSON-LD for ${directory}`);
    const data = JSON.parse(json) as { '@graph': { '@id': string; '@type': string; telephone?: string }[] };
    const publisher = data['@graph'].find((node) => node['@id'].endsWith('#publisher'));
    if (publisher?.['@type'] !== type || publisher.telephone !== (starter === 'default' ? telephone : undefined))
      throw new Error(`Wrong publisher output for ${directory}: ${json}`);
  }
};

const assertCmsPublishMode = async (directory: string, mode: 'simple' | 'editorial_workflow') => {
  const testPath = 'src/integrations/sveltia/generated-publish-mode.test.ts';
  const path = join(directory, testPath);
  await writeFile(
    path,
    `
import { expect, test } from 'vitest';
import { sveltiaConfig } from './config.ts';

test('generates the requested CMS publish mode with token authentication and content commits', () => {
  expect(sveltiaConfig.publish_mode).toBe('${mode}');
  expect(sveltiaConfig.backend.auth_methods).toEqual(['token']);
  expect(sveltiaConfig.backend.commit_messages).toEqual({
    create: 'content({{collection}}): create {{slug}}',
    update: 'content({{collection}}): update {{slug}}',
    delete: 'content({{collection}}): delete {{slug}}',
    uploadMedia: 'content(assets): upload {{path}}',
    deleteMedia: 'content(assets): delete {{path}}',
  });
});
`,
  );
  try {
    await execute('npm', ['run', 'test:unit', '--', testPath], { cwd: directory });
  } finally {
    await rm(path);
  }
};

const documentedLabelPattern = /^create_missing_label (\S+) /gmu;

const assertPerformanceBudget = async (directory: string) => {
  const guide = await readFile(join(directory, 'docs/performance-budget.md'), 'utf8');
  const { scripts } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  const { ci } = JSON.parse(await readFile(join(directory, '.lighthouserc.json'), 'utf8'));
  assert.ok(scripts['lighthouse:ci']);
  assert.match(guide, /Turnstile/u);
  assert.match(guide, /npm run lighthouse:ci/u);
  for (const [resource, maxNumericValue] of Object.entries({ script: 0, total: 125000 })) {
    const key = `resource-summary:${resource}:size`;
    assert.ok(guide.includes(key));
    assert.deepEqual(ci.assert.assertions[key], ['error', { maxNumericValue }]);
  }
};

/** README label setup must name exactly the labels the generated Dependabot configuration uses. */
const assertDependabotLabelGuide = async (directory: string, repositoryDirectory: string, github: boolean) => {
  const readme = await readFile(join(directory, 'README.md'), 'utf8');
  const documented = [...readme.matchAll(documentedLabelPattern)].map((match) => match[1]).sort();
  if (!github) {
    if (readme.includes('gh label') || documented.length)
      throw new Error(`GitLab-only project ${directory} must not document GitHub label setup.`);
    return;
  }
  const updates = (
    parse(await readFile(join(repositoryDirectory, '.github', 'dependabot.yml'), 'utf8')) as {
      updates: Array<{ labels?: string[] }>;
    }
  ).updates;
  const configured = [...new Set(updates.flatMap((update) => update.labels ?? []))].sort();
  if (!readme.includes('## Dependabot labels') || JSON.stringify(documented) !== JSON.stringify(configured))
    throw new Error(`Project ${directory} documents labels ${documented} but Dependabot uses ${configured}.`);
};

const assertGeneratedProject = async (directory: string, packageName: string, repositoryDirectory = directory) => {
  const metadata = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')) as PackageMetadata;
  if (await exists(join(directory, 'docs', 'deployment.md')))
    throw new Error('Deployment setup belongs in the consumer README, not its docs directory.');
  const deploymentGuide = await readFile(join(directory, 'README.md'), 'utf8');
  if (
    !deploymentGuide.includes('GitHub Actions') ||
    !deploymentGuide.includes('target: github-pages') ||
    deploymentGuide.includes('<!-- Forge inserts')
  )
    throw new Error('The default generated project must include its completed deployment setup guide.');
  const lockfile = (await exists(join(directory, 'package-lock.json')))
    ? await readFile(join(directory, 'package-lock.json'), 'utf8')
    : '';
  const gitignore = await readFile(join(directory, '.gitignore'), 'utf8');
  const siteConfig = await readFile(join(directory, 'src', 'config', 'site.ts'), 'utf8');
  const prefix = deriveCiPrefix(relative(repositoryDirectory, directory));
  const securityWorkflow = await readFile(join(repositoryDirectory, workflowPath('security', prefix)), 'utf8');
  const automationWorkflow = await readFile(join(repositoryDirectory, workflowPath('automation', prefix)), 'utf8');
  const projectWorkflow = await readFile(join(repositoryDirectory, workflowPath('project', prefix)), 'utf8');
  const dependabot = await readFile(join(repositoryDirectory, '.github', 'dependabot.yml'), 'utf8');
  const projectDirectory = relative(repositoryDirectory, directory).split(sep).join('/') || '.';
  const dependabotDirectory = projectDirectory === '.' ? '/' : `/${projectDirectory}`;
  if (metadata.name !== packageName) {
    throw new Error(`Expected ${directory} to use package name ${packageName}.`);
  }
  for (const path of ['.lighthouseci/', 'playwright-report/', 'test-results/']) {
    if (!gitignore.split(lineEndingPattern).includes(path)) {
      throw new Error(`Generated fixture ${directory} does not ignore ${path}.`);
    }
  }
  if (`${lockfile}\n${siteConfig}\n${securityWorkflow}\n${automationWorkflow}`.includes(templateTokenPrefix)) {
    throw new Error(`Generated fixture ${directory} contains an unresolved template token.`);
  }
  for (const expected of [
    `path: ${projectDirectory}/coverage`,
    `path: ${projectDirectory}/dist`,
    `${projectDirectory}/playwright-report`,
    `${projectDirectory}/test-results`,
    `path: ${projectDirectory}/.lighthouseci`,
  ]) {
    if (!projectWorkflow.includes(expected)) {
      throw new Error(`Generated fixture ${directory} is missing project workflow value ${JSON.stringify(expected)}.`);
    }
  }
  if (!dependabot.includes(`directory: ${dependabotDirectory}`)) {
    throw new Error(`Generated fixture ${directory} has the wrong Dependabot directory.`);
  }
  await assertPerformanceBudget(directory);
  await assertDependabotLabelGuide(directory, repositoryDirectory, true);
  if (await exists(join(directory, 'scripts/ci')))
    throw new Error('CI authoring files must not be delivered to consumers');
  const consumer = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  if (
    consumer.dependencies['@rm-industries/browser-oxfmt'] !== '^0.1.5' ||
    consumer.devDependencies.oxfmt !== '>=0.82.0 <1.0.0'
  )
    throw new Error('Generated projects must allow compatible formatter pair updates');
  if (
    consumer.scripts['ci:generate'] ||
    consumer.scripts['ci:check'] ||
    consumer.devDependencies.yaml ||
    consumer.devDependencies.zod
  )
    throw new Error('CI authoring dependencies or commands leaked into consumer');
  const updates = parse(dependabot).updates;
  if (
    !updates.some(
      (update: { 'package-ecosystem': string; directory: string }) =>
        update['package-ecosystem'] === 'github-actions' && update.directory === '/',
    )
  )
    throw new Error('Dependabot must scan root workflows including prefixed nested workflows');
  const scheduleMinutes = deriveScheduleMinutes(packageName);
  for (const [workflow, minute] of [
    [securityWorkflow, scheduleMinutes.security],
    [automationWorkflow, scheduleMinutes.automation],
  ] as const) {
    if (parse(workflow).on.schedule[0].cron !== `${minute} 5 * * 1`) throw new Error('Incorrect generated schedule');
  }
  const project = parse(projectWorkflow);
  if (!project.on.schedule?.length || !('workflow_dispatch' in project.on) || !project.jobs.validation?.if)
    throw new Error('Consumer validation must retain scheduled/manual coverage and an unconditional required result.');
  const selection = project.jobs.select.steps.find((step: { id?: string }) => step.id === 'impact');
  const selectionOutput = join(fixtureDirectory, 'selection-output');
  await writeFile(selectionOutput, '');
  await execute('bash', ['-e', '-c', selection.run], {
    cwd: repositoryDirectory,
    env: { ...process.env, EVENT_NAME: 'schedule', BASE_SHA: '', GITHUB_OUTPUT: selectionOutput },
  });
  if ((await readFile(selectionOutput, 'utf8')) !== 'affected=true\n')
    throw new Error('Packed consumer scheduled selection did not request broad coverage.');
  const required = project.jobs.validation;
  const needs = Object.fromEntries(
    required.needs.map((id: string) => [
      id,
      id === 'select'
        ? { result: 'success', outputs: { affected: 'true' } }
        : { result: id === 'lighthouse' ? 'skipped' : 'success' },
    ]),
  );
  await execute('bash', ['-e', '-c', required.steps[0].run], {
    cwd: repositoryDirectory,
    env: { ...process.env, EVENT_NAME: 'pull_request', NEEDS_JSON: JSON.stringify(needs) },
  });

  if (
    project.on.workflow_run ||
    project.jobs.deploy.environment.name !== 'github-pages' ||
    project.jobs.project ||
    project.jobs.compatibility ||
    !project.jobs.deploy.needs.includes('browser-tests')
  ) {
    throw new Error('Deployment must follow validation in the same workflow');
  }
};

try {
  const tarballDirectory = join(fixtureDirectory, 'tarball');
  const runnerDirectory = join(fixtureDirectory, 'runner');
  const projectsDirectory = join(fixtureDirectory, 'projects');
  await mkdir(tarballDirectory);
  await mkdir(runnerDirectory);
  await mkdir(projectsDirectory);
  await writeFile(
    join(runnerDirectory, 'package.json'),
    `${JSON.stringify({ name: 'create-forge-e2e-runner', private: true }, undefined, 2)}\n`,
  );

  let tarball = suppliedTarball ? resolve(suppliedTarball) : undefined;
  if (!tarball) {
    const { stdout: packOutput } = await execute(
      'npm',
      ['pack', '--ignore-scripts', '--json', '--pack-destination', tarballDirectory],
      { cwd: packageDirectory },
    );
    const [packResult] = JSON.parse(packOutput) as PackResult[];
    if (!packResult) throw new Error('npm pack did not report a tarball.');
    tarball = join(tarballDirectory, packResult.filename);
  }
  await execute('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball], {
    cwd: runnerDirectory,
  });
  const executable = join(runnerDirectory, 'node_modules', '.bin', 'create-forge');

  // Exercise npm itself at its network boundary, preserving source after either failure.
  const failureName = 'registry-failure-site';
  try {
    await execute(executable, [failureName, '--yes', '--no-git'], {
      cwd: projectsDirectory,
      env: {
        ...process.env,
        npm_config_registry: 'http://127.0.0.1:1',
        npm_config_fetch_retries: '0',
        npm_config_audit: 'false',
      },
    });
    throw new Error('Registry failure unexpectedly succeeded.');
  } catch (error) {
    const failure = error as { code?: number; stdout?: string };
    if (
      failure.code !== 1 ||
      !failure.stdout?.includes('generated project remains') ||
      failure.stdout.includes('✓ Created')
    )
      throw error;
  }
  await access(join(projectsDirectory, failureName, 'package.json'));

  const interruptName = 'interrupted-site';
  let interruptChild: ReturnType<typeof spawn> | undefined;
  const registry = createServer((_request, response) => {
    interruptChild?.kill('SIGINT');
    response.destroy();
  });
  await new Promise<void>((resolve) => registry.listen(0, '127.0.0.1', resolve));
  try {
    const address = registry.address();
    if (!address || typeof address === 'string') throw new Error('Missing registry address');
    const result = await new Promise<{ code: number | null; output: string }>((resolve, reject) => {
      let output = '';
      const timeout = setTimeout(() => {
        interruptChild?.kill('SIGKILL');
        reject(new Error('Interrupted installation timed out'));
      }, 30000);
      interruptChild = spawn(executable, [interruptName, '--yes', '--no-git'], {
        cwd: projectsDirectory,
        env: { ...process.env, npm_config_registry: `http://127.0.0.1:${address.port}`, npm_config_audit: 'false' },
      });
      interruptChild.stdout?.on('data', (chunk) => {
        output += chunk;
      });
      interruptChild.once('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      interruptChild.once('close', (code) => {
        clearTimeout(timeout);
        resolve({ code, output });
      });
    });
    if (result.code !== 130 || !result.output.includes('retry npm install') || result.output.includes('✓ Created'))
      throw new Error(`Interrupted installation lost recovery status: ${JSON.stringify(result)}`);
    await access(join(projectsDirectory, interruptName, 'package.json'));
  } finally {
    registry.closeAllConnections();
    await new Promise<void>((resolve, reject) => registry.close((error) => (error ? reject(error) : resolve())));
  }

  console.log('Verified actual registry failure and SIGINT recovery.');
  const defaultDirectory = join(projectsDirectory, 'default-site');
  const { stdout: defaultOutput } = await runGenerator(executable, projectsDirectory, ['default-site', '--yes'], {
    ...process.env,
    npm_config_package_lock: 'false',
    npm_config_package_lock_only: 'true',
    npm_config_dry_run: 'true',
  });
  if (!defaultOutput.includes('Dependencies: installed') || !defaultOutput.includes('Git repository: initialized')) {
    throw new Error('Default fixture did not report completed installation and Git setup.');
  }
  await assertGeneratedProject(defaultDirectory, 'default-site');
  await access(join(defaultDirectory, 'node_modules'));
  await execute('npm', ['run', 'format'], { cwd: defaultDirectory, maxBuffer: 10 * 1024 * 1024 });
  await access(join(defaultDirectory, '.git', 'HEAD'));
  await access(join(defaultDirectory, '.github', 'dependabot.yml'));
  await access(join(defaultDirectory, '.github', 'workflows', 'automation.yml'));
  await access(join(defaultDirectory, '.github', 'workflows', 'project.yml'));
  await access(join(defaultDirectory, '.github', 'workflows', 'security.yml'));

  const originalLock = await readFile(join(defaultDirectory, 'package-lock.json'), 'utf8');
  await execute('npm', ['ci'], { cwd: defaultDirectory, maxBuffer: 20 * 1024 * 1024 });
  if ((await readFile(join(defaultDirectory, 'package-lock.json'), 'utf8')) !== originalLock)
    throw new Error('npm ci changed the consumer lock');
  await assertCmsPublishMode(defaultDirectory, 'simple');
  await execute('npm', ['run', 'quality:core'], { cwd: defaultDirectory, maxBuffer: 20 * 1024 * 1024 });
  const map = join(defaultDirectory, 'site-urls.json');
  const productionSite = 'https://production.example.org/';
  const stagingSite = 'https://staging.example.org/';
  await writeFile(map, JSON.stringify({ staging: stagingSite, production: productionSite }));
  const { stdout: defaultSite } = await execute(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "const { getViteConfig } = await import('astro/config'); const { define } = await getViteConfig({})({ command: 'serve', mode: 'production' }); console.log(JSON.parse(define['import.meta.env.SITE']));",
    ],
    { cwd: defaultDirectory },
  );
  if (defaultSite.trim().split(lineEndingPattern).at(-1) !== productionSite)
    throw new Error('Local builds must prefer production even when listed second.');
  const changedSite = 'https://www.changed.example/nested/site/';
  await writeFile(map, JSON.stringify({ staging: stagingSite, production: changedSite }));
  await execute('npm', ['run', 'build'], { cwd: defaultDirectory, maxBuffer: 20 * 1024 * 1024 });
  const readOutput = (file: string) => readFile(join(defaultDirectory, 'dist', file), 'utf8');
  const home = await readOutput('index.html');
  const graph = JSON.parse(/<script type="application\/ld\+json">([^<]+)<\/script>/u.exec(home)?.[1] ?? '{}') as {
    '@graph'?: Array<{ '@type': string; url?: string }>;
  };
  const publicLinks = {
    canonical: /<link rel="canonical" href="([^"]+)"/u.exec(home)?.[1],
    social: /<meta property="og:url" content="([^"]+)"/u.exec(home)?.[1],
    website: graph['@graph']?.find((node) => node['@type'] === 'WebSite')?.url,
    channel: /<link>([^<]+)<\/link>/u.exec(await readOutput('rss.xml'))?.[1],
    sitemap: /<loc>([^<]+)<\/loc>/u.exec(await readOutput('sitemap-0.xml'))?.[1],
  };
  for (const [source, address] of Object.entries(publicLinks)) {
    if (address !== changedSite) throw new Error(`Missing updated public URL in ${source}`);
  }
  await execute('npm', ['run', 'validate:build'], { cwd: defaultDirectory, maxBuffer: 20 * 1024 * 1024 });

  for (const output of ['admin/index.html', 'articles/index.html', 'about/index.html', 'rss.xml']) {
    await access(join(defaultDirectory, 'dist', output));
  }

  const securityPath = '.well-known/security.txt';
  if (await exists(join(defaultDirectory, 'dist', securityPath))) throw new Error('security.txt must be opt-in.');
  const defaultWorkflow = parse(await readFile(join(defaultDirectory, workflowPath('project', undefined)), 'utf8'));
  const defaultPagesUpload = defaultWorkflow.jobs.build.steps.find((step: { uses?: string }) =>
    step.uses?.startsWith('actions/upload-pages-artifact@'),
  );
  if (defaultPagesUpload.with['include-hidden-files'])
    throw new Error('Disabled scaffolds must retain the default Pages hidden-file behavior.');

  const explicitDirectory = join(projectsDirectory, 'explicit-site');
  const expires = new Date(Date.now() + 7 * 86_400_000).toISOString();
  await runGenerator(executable, projectsDirectory, [
    'explicit-site',
    '--name',
    'explicit-package',
    '--site-name',
    'Explicit Site',
    '--description',
    'A fully specified fixture',
    '--author',
    'Forge Maintainers',
    '--url',
    'https://explicit.example.com',
    '--repository',
    'rm-industries/explicit-site',
    '--cms-publish-mode',
    'editorial',
    '--security-contact',
    'mailto:security@example.com',
    '--security-contact',
    'https://explicit.example.com/report',
    '--security-expires',
    expires,
    '--no-install',
    '--no-git',
  ]);
  await assertGeneratedProject(explicitDirectory, 'explicit-package');
  await symlink(join(defaultDirectory, 'node_modules'), join(explicitDirectory, 'node_modules'), 'junction');
  await assertCmsPublishMode(explicitDirectory, 'editorial_workflow');
  const explicitConfig = await readFile(join(explicitDirectory, 'src', 'config', 'site.ts'), 'utf8');
  for (const value of [
    'Explicit Site',
    'A fully specified fixture',
    'Forge Maintainers',
    'rm-industries/explicit-site',
  ]) {
    if (!explicitConfig.includes(value)) throw new Error(`Explicit fixture is missing ${JSON.stringify(value)}.`);
  }

  if (
    JSON.parse(await readFile(join(explicitDirectory, 'site-urls.json'), 'utf8')).production !==
    'https://explicit.example.com/'
  )
    throw new Error('Explicit fixture must configure its public URL at the Astro boundary.');

  const projectWorkflow = parse(await readFile(join(explicitDirectory, workflowPath('project', undefined)), 'utf8'));
  const pagesUpload = projectWorkflow.jobs.build.steps.find((step: { uses?: string }) =>
    step.uses?.startsWith('actions/upload-pages-artifact@'),
  );
  const deploy = projectWorkflow.jobs.deploy;
  if (
    pagesUpload.with.path !== './dist' ||
    pagesUpload.with['include-hidden-files'] !== true ||
    !deploy.needs.includes('build') ||
    !deploy.steps.some((step: { uses?: string }) => step.uses?.startsWith('actions/deploy-pages@'))
  )
    throw new Error('The native Pages deploy must consume the hidden-file-enabled build artifact.');

  // Reuse the installed consumer to build the configuration emitted by the packed initializer.
  const securityConfigPath = 'src/config/security.ts';
  const generatedSecurity = await readFile(join(explicitDirectory, securityConfigPath), 'utf8');
  const localSecurity = join(defaultDirectory, securityConfigPath);
  const build = (url = 'https://explicit.example.com/', environment = process.env) =>
    execute('npm', ['run', 'build'], {
      cwd: defaultDirectory,
      env: { ...environment, PUBLIC_SITE_URL: url },
      maxBuffer: 20 * 1024 * 1024,
    });
  await writeFile(localSecurity, generatedSecurity);
  await build();
  const deployedBody = await readFile(join(defaultDirectory, pagesUpload.with.path, securityPath), 'utf8');
  if (
    deployedBody !==
    'Contact: mailto:security@example.com\n' +
      'Contact: https://explicit.example.com/report\n' +
      `Expires: ${expires}\n` +
      'Canonical: https://explicit.example.com/.well-known/security.txt\n'
  )
    throw new Error('Generated security.txt differs from the requested contact order, expiration or site URL.');

  // Exercise the Linux action's hidden-file inclusion branch against the real output.
  const pagesArchive = join(fixtureDirectory, 'pages-artifact.tar');
  await execute('tar', [
    '--exclude=.git',
    '--exclude=.github',
    '-cf',
    pagesArchive,
    '-C',
    join(defaultDirectory, pagesUpload.with.path),
    '.',
  ]);
  const { stdout: archiveContents } = await execute('tar', ['-tf', pagesArchive]);
  const hiddenPaths = archiveContents.split(lineEndingPattern).filter((path) => /(?:^|\/)\.[^/]+/u.test(path));
  if (
    !hiddenPaths.includes(`./${securityPath}`) ||
    hiddenPaths.some((path) => ![`./${securityPath}`, './.well-known/'].includes(path))
  )
    throw new Error(`Unexpected hidden paths in Pages archive: ${hiddenPaths.join(', ')}`);

  const expectRejectedBuild = async (url: string, reason: string) => {
    try {
      await build(url);
    } catch (error) {
      const { stdout, stderr } = error as { stdout?: string; stderr?: string };
      if (`${stdout}\n${stderr}`.includes(reason)) return;
      throw error;
    }
    throw new Error(`The generated Astro build should fail with: ${reason}`);
  };
  await expectRejectedBuild('https://explicit.example.com/project/', 'security.txt requires a root deployment');
  await writeFile(localSecurity, generatedSecurity.replace(expires, '2020-01-01T00:00:00Z'));
  await expectRejectedBuild('https://explicit.example.com/', 'security.txt expiration must be in the future');
  const rollingDirectory = join(projectsDirectory, 'rolling-site');
  await runGenerator(executable, projectsDirectory, [
    'rolling-site',
    '--yes',
    '--security-contact',
    'mailto:security@example.com',
    '--security-rolling',
    '6',
    '--no-install',
    '--no-git',
  ]);
  await assertGeneratedProject(rollingDirectory, 'rolling-site');
  const rollingWorkflow = parse(await readFile(join(rollingDirectory, workflowPath('project', undefined)), 'utf8'));
  const minute = deriveScheduleMinutes('rolling-site').automation;
  const weekly = `${minute} 6 * * 2`;
  const monthly = `${minute} 9 1 * *`;
  const renewalCondition =
    "github.ref == 'refs/heads/main' && (github.event_name == 'push' || " +
    `(github.event_name == 'schedule' && github.event.schedule == '${monthly}'))`;
  const rollingUpload = rollingWorkflow.jobs.build.steps.find((step: { uses?: string }) =>
    step.uses?.startsWith('actions/upload-pages-artifact@'),
  );
  if (
    rollingWorkflow.on.schedule.map(({ cron }: { cron: string }) => cron).join(',') !== `${weekly},${monthly}` ||
    rollingUpload.if !== renewalCondition ||
    rollingUpload.with['include-hidden-files'] !== true ||
    rollingWorkflow.jobs.deploy.if !== renewalCondition ||
    !rollingWorkflow.jobs.deploy.needs.includes('validate-build') ||
    !rollingWorkflow.jobs.deploy.needs.includes('lighthouse') ||
    rollingWorkflow.jobs['smoke-deployed'].if !== renewalCondition ||
    !rollingWorkflow.jobs['smoke-deployed'].needs.includes('deploy') ||
    projectWorkflow.on.schedule.length !== 1
  )
    throw new Error('Only the monthly renewal should join production pushes in the publishing graph.');

  await writeFile(localSecurity, await readFile(join(rollingDirectory, securityConfigPath), 'utf8'));
  const clock = join(fixtureDirectory, 'build-clock.mjs');
  await writeFile(
    clock,
    "import { mock } from 'node:test';\nmock.timers.enable({ apis: ['Date'], now: Date.parse(process.env.FORGE_BUILD_TIME) });\n",
  );
  for (const [time, expiration] of [
    ['2027-08-31T12:30:00.000Z', '2028-02-29T12:30:00.000Z'],
    ['2027-09-01T12:30:00.000Z', '2028-03-01T12:30:00.000Z'],
  ]) {
    await build('https://explicit.example.com/', {
      ...process.env,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${clock}`].filter(Boolean).join(' '),
      FORGE_BUILD_TIME: time,
    });
    const body = await readFile(join(defaultDirectory, 'dist', securityPath), 'utf8');
    if (!body.includes(`Expires: ${expiration}\n`))
      throw new Error(`Rolling security.txt did not advance to ${expiration} at build time ${time}.`);
  }
  await assertPublisherBuilds(executable, defaultDirectory, 'default');
  await assertThemeFlagErrors(executable, fixtureDirectory);
  await assertThemeMatrix(executable, fixtureDirectory, 'default', defaultDirectory);
  await rm(join(defaultDirectory, 'node_modules'), { recursive: true, force: true });

  const scopedDirectory = join(projectsDirectory, 'scoped-site');
  await runGenerator(executable, projectsDirectory, [
    'scoped-site',
    '--yes',
    '--name',
    '@example/scoped-site',
    '--no-install',
    '--no-git',
  ]);
  await assertGeneratedProject(scopedDirectory, '@example/scoped-site');

  const gitlabDirectory = join(projectsDirectory, 'gitlab-site');
  const gitlabRun = await runGenerator(executable, projectsDirectory, [
    'gitlab-site',
    '--yes',
    '--ci-providers',
    'gitlab',
    '--no-install',
    '--no-git',
  ]);
  const gitlab = parse(await readFile(join(gitlabDirectory, '.gitlab-ci.yml'), 'utf8'));
  if (
    gitlab['browser-tests'].needs[0].job !== 'build' ||
    !gitlab.deploy.rules[0].if ||
    gitlab.deploy.pages.publish !== './dist' ||
    gitlab['smoke-deployed'].needs[0].job !== 'deploy' ||
    (await exists(join(gitlabDirectory, '.github/workflows/project.yml')))
  )
    throw new Error('GitLab bootstrap did not select the requested provider');
  const discovered = 'https://example.gitlab.io/site/';
  if ((await gitlabBuildUrl(gitlabDirectory, { CI_PAGES_URL: discovered })) !== discovered)
    throw new Error('The GitLab build must discover its Pages address.');
  await writeFile(
    join(gitlabDirectory, 'site-urls.json'),
    JSON.stringify({ production: 'https://www.example.org/a/b/' }),
  );
  if (
    (await gitlabBuildUrl(gitlabDirectory, { CI_PAGES_URL: discovered })) !== 'https://www.example.org/a/b/' ||
    (await readFile(join(gitlabDirectory, 'deployment.env'), 'utf8')) !==
      'DEPLOYMENT_URL=https://www.example.org/a/b/\n'
  )
    throw new Error('The GitLab build and deployment report must prefer the edited address.');
  await assertDependabotLabelGuide(gitlabDirectory, gitlabDirectory, false);
  if (gitlabRun.stdout.includes('Dependabot labels'))
    throw new Error('GitLab-only bootstrap output must not point to GitHub label setup.');

  const sharedRepository = join(projectsDirectory, 'shared-repository');
  await mkdir(sharedRepository);
  await writeFile(join(sharedRepository, '.gitlab-ci.yml'), 'existing gitlab configuration\n');
  await mkdir(join(sharedRepository, '.github'));
  await writeFile(join(sharedRepository, '.github/dependabot.yml'), 'existing dependency configuration\n');
  await runGenerator(executable, sharedRepository, [
    'site',
    '--yes',
    '--repository-root',
    '.',
    '--ci-prefix',
    'docs',
    '--ci-providers',
    'github,gitlab',
    '--node-version',
    '24',
    '--no-install',
    '--no-git',
  ]);
  const nestedGitlab = parse(await readFile(join(sharedRepository, '.gitlab/ci/docs.yml'), 'utf8'));
  await access(join(sharedRepository, '.github/workflows/docs-project.yml'));
  if (
    nestedGitlab.format.image !== 'node:24' ||
    nestedGitlab.compatibility ||
    nestedGitlab.default.before_script[0] !== "cd 'site'" ||
    nestedGitlab.deploy.rules[0].when !== 'never' ||
    nestedGitlab.deploy.pages.publish !== 'site/dist' ||
    (await readFile(join(sharedRepository, '.gitlab-ci.yml'), 'utf8')) !== 'existing gitlab configuration\n' ||
    (await readFile(join(sharedRepository, '.github/dependabot.yml'), 'utf8')) !== 'existing dependency configuration\n'
  )
    throw new Error('Combined-provider bootstrap did not preserve shared repository configuration');

  const currentDirectory = join(projectsDirectory, 'current-directory-site');
  await mkdir(currentDirectory);
  await runGenerator(executable, currentDirectory, ['.', '--yes', '--no-install', '--no-git']);
  await assertGeneratedProject(currentDirectory, 'current-directory-site');

  const nestedRepository = join(projectsDirectory, 'nested-repository');
  const nestedDirectory = join(nestedRepository, 'website');
  await mkdir(nestedRepository);
  await writeFile(join(nestedRepository, 'README.md'), 'Existing repository content\n');
  const nestedArguments = ['website', '--yes', '--repository-root', '.', '--no-git'];
  const { stdout: nestedOutput } = await runGenerator(executable, nestedRepository, nestedArguments);
  await assertGeneratedProject(nestedDirectory, 'website', nestedRepository);
  const nestedReadme = await readFile(join(nestedRepository, 'README.md'), 'utf8');
  if (nestedReadme !== 'Existing repository content\n' || (await exists(join(nestedDirectory, '.github')))) {
    throw new Error('Nested fixture did not preserve repository content or configure repository automation.');
  }
  if (!nestedOutput.includes('Dependencies: installed')) {
    throw new Error('Nested fixture did not install dependencies from its project root.');
  }
  // The nested layout and custom base URL need their own production build contract.
  await execute('npm', ['run', 'build'], { cwd: nestedDirectory, maxBuffer: 20 * 1024 * 1024 });
  await execute('npm', ['run', 'validate:build'], { cwd: nestedDirectory, maxBuffer: 20 * 1024 * 1024 });
  await access(join(nestedDirectory, 'dist', 'index.html'));
  await rm(join(nestedDirectory, 'node_modules'), { recursive: true, force: true });

  const noInstallDirectory = join(projectsDirectory, 'no-install-site');
  const { stdout: noInstallOutput } = await runGenerator(executable, projectsDirectory, [
    'no-install-site',
    '--yes',
    '--no-install',
    '--no-git',
  ]);
  await assertGeneratedProject(noInstallDirectory, 'no-install-site');
  if (await exists(join(noInstallDirectory, 'package-lock.json')))
    throw new Error('Ordinary no-install creation must not deliver a lockfile.');
  if (
    (await exists(join(noInstallDirectory, 'node_modules'))) ||
    (await exists(join(noInstallDirectory, '.git'))) ||
    !noInstallOutput.includes('npm install')
  ) {
    throw new Error('No-install fixture did not preserve its requested setup state or next steps.');
  }

  const prefixedPagesDirectory = join(projectsDirectory, 'prefixed-pages');
  const prefixedPagesUrl = 'https://example.gitlab.io/site/staging/';
  await runGenerator(executable, projectsDirectory, [
    'prefixed-pages',
    '--yes',
    '--no-install',
    '--no-git',
    '--ci-providers',
    'github,gitlab',
    '--primary-ci',
    'gitlab',
    '--deployment',
    JSON.stringify({
      name: 'staging',
      sourceBranch: 'dev',
      target: 'gitlab-pages',
      pathPrefix: 'staging',
      url: prefixedPagesUrl,
    }),
  ]);
  const prefixedGuide = await readFile(join(prefixedPagesDirectory, 'README.md'), 'utf8');
  if (!prefixedGuide.includes('Premium or Ultimate') || !prefixedGuide.includes('pathPrefix: staging'))
    throw new Error('Prefixed Pages must document its capability requirement and persistent prefix.');
  const prefixedPipeline = parse(await readFile(join(prefixedPagesDirectory, '.gitlab-ci.yml'), 'utf8')) as {
    deploy: { pages: { path_prefix?: string; expire_in?: string }; environment: { url: string } };
  };
  const prefixedValidation = parse(await readFile(join(prefixedPagesDirectory, '.gitlab-ci.yml'), 'utf8')) as Record<
    string,
    { rules?: Array<{ when?: string }> }
  >;
  if (!prefixedValidation.build?.rules?.some((rule) => !rule.when || rule.when === 'on_success'))
    throw new Error('Single-environment GitLab consumer jobs must admit workflow-approved merge requests.');
  if (
    prefixedPipeline.deploy.pages.path_prefix !== 'staging' ||
    prefixedPipeline.deploy.pages.expire_in !== 'never' ||
    prefixedPipeline.deploy.environment.url !== '$DEPLOYMENT_URL' ||
    JSON.parse(await readFile(join(prefixedPagesDirectory, 'site-urls.json'), 'utf8')).staging !== prefixedPagesUrl
  ) {
    throw new Error('Prefixed Pages must preserve the persistent prefix and matching site/deployment URL.');
  }

  await writeFile(join(prefixedPagesDirectory, 'site-urls.json'), JSON.stringify({ staging: discovered }));
  await assert.rejects(gitlabBuildUrl(prefixedPagesDirectory), /path prefix/u);

  const reminder = 'Before pushing, complete Cloudflare Pages setup in README.md';
  assert.ok(!defaultOutput.includes(reminder));
  const single = await runGenerator(executable, projectsDirectory, [
    'single-site',
    '--yes',
    '--no-install',
    '--no-git',
    '--ci-providers',
    'gitlab',
    '--deployment',
    JSON.stringify({
      name: 'production',
      sourceBranch: 'release',
      target: 'cloudflare-pages',
      project: 'single-site',
      url: 'https://single-site.pages.dev',
    }),
  ]);
  assert.ok(single.stdout.includes(reminder));
  const singleDirectory = join(projectsDirectory, 'single-site');
  const singleGuide = await readFile(join(singleDirectory, 'README.md'), 'utf8');
  assert.match(singleGuide, /Primary CI is GitLab CI.*single-site.*release.*masked, protected GitLab variables/s);
  assert.deepEqual(await validateInternalLinks(singleDirectory), []);

  const cloudflareDirectory = join(projectsDirectory, 'cloudflare-site');
  const cloudflareRun = await runGenerator(executable, projectsDirectory, [
    'cloudflare-site',
    '--starter',
    'minimal',
    '--site-name',
    'Example Business',
    '--yes',
    '--no-install',
    '--no-git',
    '--ci-providers',
    'github,gitlab',
    '--deployment',
    JSON.stringify({
      name: 'production',
      sourceBranch: 'main',
      target: 'cloudflare-pages',
      project: 'example-site',
      url: 'https://example-site.pages.dev',
    }),
    '--deployment',
    JSON.stringify({
      name: 'staging',
      sourceBranch: 'dev',
      target: 'cloudflare-pages',
      project: 'staging-site',
      smokeHeaders: { 'CF-Access-Client-Id': 'ACCESS_ID', 'CF-Access-Client-Secret': 'ACCESS_SECRET' },
      url: 'https://staging.example.com/preview/',
    }),
  ]);

  const generatorMetadata = JSON.parse(await readFile(join(packageDirectory, 'package.json'), 'utf8')) as {
    devDependencies: Record<string, string>;
  };
  const cloudflareGuide = await readFile(join(cloudflareDirectory, 'README.md'), 'utf8');
  await assertPerformanceBudget(cloudflareDirectory);
  await assertDependabotLabelGuide(cloudflareDirectory, cloudflareDirectory, true);
  assert.ok(cloudflareRun.stdout.includes(reminder));
  assert.match(
    cloudflareGuide,
    /Primary CI is GitHub Actions.*staging-site.*GitHub environment secrets.*SMOKE_TRUSTED_ORIGIN/s,
  );
  if (!cloudflareRun.stdout.includes('Create missing Dependabot labels'))
    throw new Error('GitHub bootstrap output must point to Dependabot label setup.');
  for (const expected of ['staging-site', 'sourceBranch: dev', 'CLOUDFLARE_API_TOKEN', 'PUBLIC_SITE_URL'])
    if (!cloudflareGuide.includes(expected)) throw new Error(`Cloudflare deployment guide is missing ${expected}.`);
  const cloudflareMetadata = JSON.parse(await readFile(join(cloudflareDirectory, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  for (const dependency of [
    '@astrojs/rss',
    '@fontsource/fira-code',
    '@rm-industries/browser-oxfmt',
    '@rm-industries/content-model',
    '@sveltia/cms',
    '@tailwindcss/typography',
  ]) {
    if (dependency in cloudflareMetadata.dependencies || dependency in cloudflareMetadata.devDependencies)
      throw new Error(`Unexpected minimal starter dependency: ${dependency}.`);
  }
  for (const path of [
    'src/content.config.ts',
    'src/config/content-models',
    'src/integrations/sveltia',
    'tests/cms-formatting.spec.ts',
    'docs/guides/content-and-cms.md',
  ]) {
    if (await exists(join(cloudflareDirectory, path))) throw new Error(`Unexpected minimal starter file: ${path}.`);
  }
  const guideProblems = await validateInternalLinks(cloudflareDirectory);
  if (guideProblems.length) throw new Error(JSON.stringify(guideProblems));

  const cloudflareWorkflow = await readFile(join(cloudflareDirectory, workflowPath('project', undefined)), 'utf8');
  const gitlabCloudflare = await readFile(join(cloudflareDirectory, '.gitlab-ci.yml'), 'utf8');
  for (const pipeline of [cloudflareWorkflow, gitlabCloudflare]) {
    for (const project of ['example-site', 'staging-site']) {
      if (!pipeline.includes(JSON.stringify({ name: project, pages_build_output_dir: 'public' })))
        throw new Error(`The minimal starter pipeline must configure Wrangler for ${project}.`);
    }
  }

  const cloudflareRules = parse(gitlabCloudflare).build.rules;
  await writeFile(
    join(cloudflareDirectory, 'site-urls.json'),
    JSON.stringify(
      {
        production: 'https://example-site.pages.dev',
        staging: 'https://new.example.org/site/test/',
      },
      null,
      2,
    ) + '\n',
  );
  if (
    (await gitlabBuildUrl(cloudflareDirectory, cloudflareRules[1].variables)) !==
      'https://new.example.org/site/test/' ||
    (await gitlabBuildUrl(cloudflareDirectory, cloudflareRules[0].variables)) !== 'https://example-site.pages.dev/'
  )
    throw new Error('Changing staging must leave the production build URL intact.');

  const cloudflareLock = JSON.parse(await readFile(join(cloudflareDirectory, 'package-lock.json'), 'utf8')) as {
    packages: Record<string, { version?: string; integrity?: string; devDependencies?: Record<string, string> }>;
  };
  const wrangler = cloudflareLock.packages['node_modules/wrangler'];
  if (
    !cloudflareMetadata.devDependencies.wrangler ||
    cloudflareMetadata.devDependencies.wrangler !== generatorMetadata.devDependencies.wrangler ||
    cloudflareLock.packages['']?.devDependencies?.wrangler !== cloudflareMetadata.devDependencies.wrangler ||
    !wrangler?.version ||
    !wrangler.integrity ||
    (await exists(join(cloudflareDirectory, 'node_modules'))) ||
    (await exists(join(cloudflareDirectory, 'tools', 'cloudflare')))
  ) {
    throw new Error('Cloudflare bootstrap must resolve Wrangler in the site lockfile without installing dependencies.');
  }
  await runGenerator('npm', cloudflareDirectory, ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
  await symlink(join(cloudflareDirectory, 'node_modules'), join(singleDirectory, 'node_modules'), 'junction');
  await runGenerator('npm', singleDirectory, ['run', 'format']);
  await runGenerator('npm', cloudflareDirectory, ['run', 'quality:core']);
  for (const output of ['admin', 'articles', 'about', 'rss.xml']) {
    if (await exists(join(cloudflareDirectory, 'dist', output)))
      throw new Error(`Minimal starter unexpectedly built ${output}.`);
  }
  for (const output of ['404.html', 'sitemap-index.xml']) {
    await access(join(cloudflareDirectory, 'dist', output));
  }
  const stagingUrl = 'https://updated.example.com/nested/preview/';
  const mapPath = join(cloudflareDirectory, 'site-urls.json');
  const urls = JSON.parse(await readFile(mapPath, 'utf8'));
  await writeFile(mapPath, JSON.stringify({ ...urls, staging: stagingUrl }));
  await execute('npm', ['run', 'build'], {
    cwd: cloudflareDirectory,
    env: { ...process.env, FORGE_DEPLOYMENT: 'staging' },
    maxBuffer: 10 * 1024 * 1024,
  });
  await runGenerator('npm', cloudflareDirectory, ['run', 'typecheck']);
  const canonicalLinkPattern = /<link rel="canonical" href="([^"]+)"/u;
  const { stdout: builtHome } = await execute(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
import { preview } from 'astro';
const server = await preview({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
try {
  const path = new URL('${stagingUrl}').pathname;
  const response = await fetch(\`http://127.0.0.1:\${server.port}\${path}\`, { redirect: 'error' });
  if (!response.ok) throw new Error(\`Preview returned \${response.status} for \${path}.\`);
  process.stdout.write(await response.text());
} finally {
  await server.stop();
}
`,
    ],
    {
      cwd: cloudflareDirectory,
      env: { ...process.env, FORGE_DEPLOYMENT: 'staging' },
      timeout: 30_000,
    },
  );
  if (!/<h1[^>]*>Example Business<\/h1>/u.test(builtHome))
    throw new Error('The minimal homepage must use the supplied site name.');
  if (canonicalLinkPattern.exec(builtHome)?.[1] !== stagingUrl)
    throw new Error('The staging artifact must use its selected canonical URL and base path.');
  const { stdout: selectedNodeUrl } = await execute(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "process.env.NODE_ENV = 'production'; const { getViteConfig } = await import('astro/config'); const { define } = await getViteConfig({})({ command: 'serve', mode: 'production' }); console.log(JSON.stringify({ site: JSON.parse(define['import.meta.env.SITE']), base: JSON.parse(define['import.meta.env.BASE_URL']) }));",
    ],
    {
      cwd: cloudflareDirectory,
      env: { ...process.env, FORGE_DEPLOYMENT: 'staging' },
    },
  );
  const selectedSettings = JSON.parse(selectedNodeUrl.trim().split('\n').at(-1) ?? 'null') as {
    site?: string;
    base?: string;
  };
  if (selectedSettings.site !== stagingUrl || selectedSettings.base !== '/nested/preview/')
    throw new Error('Node-based browser and Lighthouse tooling must use the same selected canonical URL.');
  const { stdout: wranglerVersion } = await execute(
    process.execPath,
    [join(cloudflareDirectory, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), '--version'],
    {
      cwd: cloudflareDirectory,
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: 'false',
        WRANGLER_LOG_PATH: join(fixtureDirectory, 'wrangler.log'),
      },
    },
  );
  if (!wranglerVersion.includes(wrangler.version)) {
    throw new Error('The installed deployment CLI must match the resolved Wrangler version.');
  }

  await assertPublisherBuilds(executable, cloudflareDirectory, 'minimal');
  await assertThemeMatrix(executable, fixtureDirectory, 'minimal', cloudflareDirectory);

  const conflictDirectory = join(projectsDirectory, 'conflict-site');
  await mkdir(conflictDirectory);
  await writeFile(join(conflictDirectory, 'existing.txt'), 'preserve me\n');
  let conflictExitCode: number | undefined;
  let conflictOutput = '';
  try {
    await runGenerator(executable, projectsDirectory, ['conflict-site', '--yes', '--no-install', '--no-git']);
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { code?: number; stdout?: string };
    conflictExitCode = typeof failure.code === 'number' ? failure.code : undefined;
    conflictOutput = failure.stdout ?? '';
  }
  const conflictEntries = await readdir(conflictDirectory);
  const existingContent = await readFile(join(conflictDirectory, 'existing.txt'), 'utf8');
  if (
    conflictExitCode !== 1 ||
    !conflictOutput.includes('is not empty. No files were changed.') ||
    conflictEntries.join('\n') !== 'existing.txt' ||
    existingContent !== 'preserve me\n'
  ) {
    throw new Error('Conflict fixture did not fail safely with its existing filesystem state intact.');
  }

  console.log(
    `Verified ${tarball} across 20 isolated generator behavior fixtures and packed consumer build validation.`,
  );
} finally {
  await rm(fixtureDirectory, { recursive: true, force: true });
}

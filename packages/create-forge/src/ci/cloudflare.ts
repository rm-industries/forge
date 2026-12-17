import type { DeploymentEnvironment } from './deployment.ts';
import { shellQuote } from './generation-options.ts';

export type CloudflareDeployment = Extract<DeploymentEnvironment, { target: 'cloudflare-pages' }>;
export const installCloudflareTool = 'npm ci --ignore-scripts';
export const verifyCloudflareArtifact = 'test -f dist/index.html';
export function cloudflareDeployCommand(deployment: CloudflareDeployment) {
  const config = JSON.stringify({ name: deployment.project, pages_build_output_dir: 'public' });
  return [
    'test -n "$CLOUDFLARE_ACCOUNT_ID"',
    'test -n "$CLOUDFLARE_API_TOKEN"',
    'deploymentTool="$(pwd)/node_modules/wrangler/bin/wrangler.js"',
    'deploymentDirectory="$(mktemp -d)"',
    `trap 'rm -rf "$deploymentDirectory"' EXIT`,
    'mkdir "$deploymentDirectory/public"',
    'cp -R dist/. "$deploymentDirectory/public/"',
    `printf '%s\\n' ${shellQuote(config)} > "$deploymentDirectory/wrangler.json"`,
    'cd "$deploymentDirectory"',
    `node "$deploymentTool" pages deploy public --project-name ${shellQuote(deployment.project)} --branch ${shellQuote(deployment.sourceBranch)}`,
  ].join('\n');
}

const cloudflareProjectCheckScript = `
const [project, branch] = process.argv.slice(1);
for (const key of ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"])
  if (!process.env[key]?.trim()) throw new Error("Set " + key + " for this deployment environment and check branch restrictions.");
let data;
try {
  const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID) + '/pages/projects/' + encodeURIComponent(project), { headers: { Authorization: 'Bearer ' + process.env.CLOUDFLARE_API_TOKEN }, signal: AbortSignal.timeout(30000) });
  if (response.ok) data = await response.json();
} catch {
  throw new Error('Could not read the Cloudflare Pages API response. Check connectivity and service status, then retry.');
}
if (data?.success !== true || data.result?.name !== project || typeof data.result.production_branch !== 'string')
  throw new Error('Cannot verify Pages project ' + project + '. Check the account ID, project name and API token permissions. Create the Direct Upload project if missing.');
if (data.result.source)
  throw new Error('Pages project ' + project + ' has a source integration. Use a Direct Upload project and update the deployment target.');
if (data.result.production_branch !== branch)
  throw new Error('Pages project ' + project + ' has a different production branch. Set the production branch to ' + branch + ' or correct the deployment target.');
`;
export function cloudflareProjectCheckCommand(deployment: CloudflareDeployment) {
  return `node --input-type=module -e ${shellQuote(cloudflareProjectCheckScript)} ${shellQuote(deployment.project)} ${shellQuote(deployment.sourceBranch)}`;
}

// GitHub repository settings that generated workflows depend on but Forge cannot change:
// the README guides and the post-create reminders for each.

import type { GeneratorOptions } from './options';

type Providers = GeneratorOptions['ciProviders'];

export const usesGithubActions = (providers: Providers) => (providers ?? ['github']).includes('github');

/** Post-create reminders for GitHub repository setup; empty when GitHub is not used. */
export const githubSetupReminders = (providers: Providers): string[] =>
  usesGithubActions(providers)
    ? [
        'Enable the GitHub dependency graph before opening your first pull request.',
        'See the README deployment setup for eligibility and troubleshooting.',
        'Create missing Dependabot labels: see "Dependabot labels" in README.md.',
      ]
    : [];

export const dependencyGraphGuide = (securityWorkflowLink: string) => [
  '### GitHub dependency graph',
  '',
  `The \`Review dependencies\` job in the [security workflow](${securityWorkflowLink}) needs the`,
  'GitHub dependency graph. Complete this before opening the first pull request:',
  '',
  '- [ ] Confirm the repository is eligible. Dependency review is available for public repositories.',
  '      Private and internal repositories also need GitHub Code Security or GitHub Advanced Security.',
  '- [ ] Enable the graph. Eligibility alone does not enable the graph. In the repository, open',
  '      **Settings** → **Advanced Security** → **Dependency graph** → **Enable**. Older versions of',
  '      the settings UI show **Advanced Security** as **Code security**.',
  '      Organization policy may manage this setting; ask an organization owner if it is locked.',
  '',
  'A failed `Review dependencies` job has one of two causes:',
  '',
  '- **Disabled graph.** The error begins "Dependency review is not supported" (the rest of the',
  '  message varies) and asks you to enable the dependency graph. It lists no vulnerable packages.',
  '  Enable the setting, then re-run the failed job. You do not need to regenerate the project or',
  '  edit the workflow.',
  '- **Vulnerability finding.** The log lists packages with high or critical advisories introduced',
  '  by the pull request. Update or remove the dependency. Do not lower `fail-on-severity` or make',
  '  the job advisory.',
  '',
  'If the repository cannot become eligible, remove the `dependency-review` job from your owned',
  'YAML and keep an equivalent review process.',
];

export const dependabotLabelGuidePlaceholder =
  '<!-- Forge inserts the Dependabot label setup here during bootstrap. -->';

/** Labels referenced by the starter `.github/dependabot.yml`; tests keep the two in sync. */
const dependabotLabels = [
  { name: 'dependencies', color: '0366d6', description: 'Pull requests that update a dependency file' },
  { name: 'npm', color: 'cb3837', description: 'Pull requests that update npm dependencies' },
  { name: 'github-actions', color: '2088ff', description: 'Pull requests that update GitHub Actions dependencies' },
] as const;

/** README section for initializing missing Dependabot labels; empty when GitHub is not used. */
export function createDependabotLabelGuide(providers: Providers): string {
  if (!usesGithubActions(providers)) return '';
  return [
    '## Dependabot labels',
    '',
    'Dependabot pull requests use `dependencies` plus the ecosystem label `npm` or',
    '`github-actions`. GitHub omits configured labels that do not exist, so create any',
    'missing labels once after creating the repository. Run this from the repository',
    'while authenticated with the GitHub CLI:',
    '',
    '```sh',
    'existing_labels="$(gh label list --limit 1000 --json name --jq \'.[].name\')"',
    'create_missing_label() {',
    '  if ! printf \'%s\\n\' "$existing_labels" | grep -F -x -i -q -- "$1"; then',
    '    gh label create "$1" --color "$2" --description "$3"',
    '  fi',
    '}',
    ...dependabotLabels.map((label) => `create_missing_label ${label.name} ${label.color} '${label.description}'`),
    '```',
    '',
    'The script only creates labels that are missing. Existing labels, including their',
    'colors and descriptions, stay unchanged, so running it again is safe. Do not add',
    '`--force`: it overwrites existing colors and descriptions.',
  ].join('\n');
}

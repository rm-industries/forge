import { usesGithubActions } from './github-setup.ts';
import type { GeneratorOptions } from './options';

export const dependabotLabelGuidePlaceholder =
  '<!-- Forge inserts the Dependabot label setup here during bootstrap. -->';

/** Labels referenced by the starter `.github/dependabot.yml`; tests keep the two in sync. */
const dependabotLabels = [
  { name: 'dependencies', color: '0366d6', description: 'Pull requests that update a dependency file' },
  { name: 'npm', color: 'cb3837', description: 'Pull requests that update npm dependencies' },
  { name: 'github-actions', color: '2088ff', description: 'Pull requests that update GitHub Actions dependencies' },
] as const;

export const dependabotLabelReminder = 'Create missing Dependabot labels: see "Dependabot labels" in README.md.';

/** README section for initializing missing Dependabot labels; empty when GitHub is not used. */
export function createDependabotLabelGuide(providers: GeneratorOptions['ciProviders']): string {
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

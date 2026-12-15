// GitHub repository settings that generated workflows depend on but Forge cannot change.

type Providers = ReadonlyArray<'github' | 'gitlab'> | undefined;

export const usesGithubActions = (providers: Providers) => (providers ?? ['github']).includes('github');

export const dependencyGraphReminder = 'Enable the GitHub dependency graph before opening your first pull request.';

export const dependencyGraphGuide = (securityWorkflowLink: string) => [
  '### GitHub dependency graph',
  '',
  `The \`Review dependencies\` job in the [security workflow](${securityWorkflowLink}) needs the`,
  'GitHub dependency graph. Complete this before opening the first pull request:',
  '',
  '- [ ] Confirm the repository is eligible. Dependency review is available for public repositories.',
  '      Private and internal repositories also need GitHub Code Security or GitHub Advanced Security.',
  '- [ ] Enable the graph. Eligibility alone does not enable the graph. In the repository **Settings**,',
  '      open **Advanced Security** (or **Code security** on older plans) and enable **Dependency graph**.',
  '      Organization policy may manage this setting; ask an organization owner if it is locked.',
  '',
  'A failed `Review dependencies` job has one of two causes:',
  '',
  '- **Disabled graph.** The log says "Dependency review is not supported on this repository" and',
  '  asks you to enable the dependency graph. It lists no vulnerable packages. Enable the setting,',
  '  then re-run the failed job. You do not need to regenerate the project or edit the workflow.',
  '- **Vulnerability finding.** The log lists packages with high or critical advisories introduced',
  '  by the pull request. Update or remove the dependency. Do not lower `fail-on-severity` or make',
  '  the job advisory.',
  '',
  'If the repository cannot become eligible, remove the `dependency-review` job from your owned',
  'YAML and keep an equivalent review process.',
];

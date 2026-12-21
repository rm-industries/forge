import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  addPeerReleaseNotes,
  createPeerUpgradePlan,
  extendPeerRange,
  peerRangeFor,
  preparePeerUpgrade,
} from './prepare-peer-upgrade.ts';

const rootManifest = { devDependencies: { '@sveltia/cms': '^0.207.1', astro: '^7.2.4' } };
const contentModelManifest = {
  version: '1.1.0',
  peerDependencies: { '@sveltia/cms': '>=0.207.1 <0.208.0', astro: '^7.2.3' },
};

const temporaryDirectories: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { force: true, recursive: true })));
});

describe('peer upgrade preparation', () => {
  test('keeps a version already covered by the peer range unchanged', () => {
    expect(createPeerUpgradePlan(rootManifest, contentModelManifest, '@sveltia/cms', '0.207.9')).toMatchObject({
      changed: false,
      nextPackageVersion: '1.1.0',
      nextPeerRange: '>=0.207.1 <0.208.0',
    });
  });

  test('prepares a bounded pre-1.0 peer range and content-model patch release', () => {
    expect(createPeerUpgradePlan(rootManifest, contentModelManifest, '@sveltia/cms', '0.212.2')).toMatchObject({
      changed: true,
      nextDevelopmentRange: '^0.212.2',
      nextPeerRange: '>=0.193.2 <0.213.0',
      nextPackageVersion: '1.1.1',
    });
  });

  test('uses a caret range for stable peers', () => {
    expect(peerRangeFor('8.1.2')).toBe('^8.1.2');
  });

  test('extends a pre-1.0 range continuously through the target minor', () => {
    expect(extendPeerRange('>=0.207.1 <0.208.0', '0.212.2', '0.193.2')).toBe('>=0.193.2 <0.213.0');
  });

  test('rejects undeclared peers', () => {
    expect(() => createPeerUpgradePlan(rootManifest, contentModelManifest, 'unknown', '1.0.0')).toThrow(
      /does not declare unknown/,
    );
  });

  test('adds idempotent compatibility release notes', () => {
    const plan = createPeerUpgradePlan(rootManifest, contentModelManifest, '@sveltia/cms', '0.212.2');
    const changelog = '# Changelog\n\nIntroduction.\n\n## 1.1.0\n\n- Previous release.\n';
    const updated = addPeerReleaseNotes(changelog, plan);
    expect(updated).toContain('## 1.1.1');
    expect(updated).toContain('supported peer range from\n');
    expect(updated).toContain('`>=0.207.1 <0.208.0` to `>=0.193.2 <0.213.0`.');
    expect(updated.split('\n').every((line) => line.length <= 120)).toBe(true);
    expect(addPeerReleaseNotes(updated, plan)).toBe(updated);
  });

  test('writes only the root test range and content-model release metadata', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'forge-peer-upgrade-'));
    temporaryDirectories.push(directory);
    await mkdir(join(directory, 'packages/content-model'), { recursive: true });
    await writeFile(join(directory, 'package.json'), `${JSON.stringify(rootManifest, undefined, 2)}\n`);
    await writeFile(
      join(directory, 'packages/content-model/package.json'),
      `${JSON.stringify(contentModelManifest, undefined, 2)}\n`,
    );
    await writeFile(
      join(directory, 'packages/content-model/CHANGELOG.md'),
      '# Changelog\n\nIntroduction.\n\n## 1.1.0\n\n- Previous release.\n',
    );

    await preparePeerUpgrade({
      cwd: directory,
      dependency: '@sveltia/cms',
      targetVersion: '0.212.2',
      write: true,
    });

    const updatedRoot = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
    const updatedContentModel = JSON.parse(
      await readFile(join(directory, 'packages/content-model/package.json'), 'utf8'),
    );
    expect(updatedRoot).toEqual({ devDependencies: { '@sveltia/cms': '^0.212.2', astro: '^7.2.4' } });
    expect(updatedContentModel).toEqual({
      ...contentModelManifest,
      version: '1.1.1',
      peerDependencies: {
        '@sveltia/cms': '>=0.193.2 <0.213.0',
        astro: '^7.2.3',
      },
    });
    await expect(readFile(join(directory, 'packages/content-model/CHANGELOG.md'), 'utf8')).resolves.toContain(
      '## 1.1.1',
    );
  });
});

describe('markdownlint compatibility', () => {
  const root = { devDependencies: { markdownlint: '0.42.2' } };
  const rule = {
    version: '0.1.1',
    devDependencies: { markdownlint: '^0.42.2' },
    peerDependencies: { markdownlint: '^0.42.0' },
  };

  test('adds only the validated line and writes one patch on retry', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'forge-rule-'));
    temporaryDirectories.push(cwd);
    const dir = join(cwd, 'packages/markdownlint-frontmatter');
    await mkdir(dir, { recursive: true });
    await writeFile(join(cwd, 'package.json'), JSON.stringify(root));
    await writeFile(join(dir, 'package.json'), JSON.stringify(rule));
    await writeFile(join(dir, 'CHANGELOG.md'), '# Changelog\n\n## 0.1.1\n');
    const options = { cwd, dependency: 'markdownlint', targetVersion: '0.45.1', write: true };
    await expect(preparePeerUpgrade(options)).resolves.toMatchObject({
      nextPeerRange: '^0.42.0 || ^0.45.1',
      nextPackageVersion: '0.1.2',
    });
    await expect(preparePeerUpgrade(options)).resolves.toMatchObject({
      changed: false,
      previousDevelopmentRange: '0.45.1',
      previousPackageVersion: '0.1.2',
    });
    expect(JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))).toMatchObject({
      devDependencies: { markdownlint: '^0.45.1' },
    });
    await expect(readFile(join(dir, 'CHANGELOG.md'), 'utf8')).resolves.toContain(
      '## 0.1.2\n\n- Validate markdownlint 0.45.1',
    );
  });
  test.each(['latest', '0.43', '0.43.0-beta.1', 'v0.43.0'])('rejects non-stable or inexact target %s', (target) => {
    expect(() => createPeerUpgradePlan(root, rule, 'markdownlint', target)).toThrow(/version/);
  });
  test('leaves the pin unchanged for a supported patch', () => {
    expect(createPeerUpgradePlan(root, rule, 'markdownlint', '0.42.9')).toMatchObject({
      changed: false,
      nextDevelopmentRange: '0.42.2',
    });
  });
});

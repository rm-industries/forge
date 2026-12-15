import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/**
 * Project-relative paths (forward slashes) of the files under `root` whose path and text, joined by a newline,
 * match `pattern`. Files inside a `skipDirectories` segment, or rejected by `include`, are not read.
 */
export const filesMatching = async (
  root: string,
  pattern: RegExp,
  {
    skipDirectories = [],
    include = () => true,
  }: { skipDirectories?: string[]; include?: (path: string) => boolean } = {},
) => {
  const skipped = new Set(skipDirectories);
  const matches: string[] = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const segments = relative(root, join(entry.parentPath, entry.name)).split(sep);
    const path = segments.join('/');
    if (segments.some((segment) => skipped.has(segment)) || !include(path)) continue;
    if (pattern.test(`${path}\n${await readFile(join(root, path), 'utf8')}`)) matches.push(path);
  }
  return matches;
};

/**
 * Write the run body's project files (`body.workforce.files`, path → text) into the directory the runtime's launcher
 * serves. A path that could leave the directory (absolute, `..`, a drive, a NUL) is refused — the run body is data from
 * the API, but the container still never trusts a path it is about to join.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';

/** The reason `relative` cannot be a project file path, or null. */
export function projectPathProblem(relative) {
  if (typeof relative !== 'string' || relative === '') return 'empty path';
  if (relative.includes('\0')) return 'path has a NUL';
  if (/^([a-zA-Z]:|[\\/])/.test(relative)) return 'path is absolute';
  if (relative.split(/[\\/]/).some((part) => part === '..')) return 'path leaves the project';
  return null;
}

/** Writes every file under `dir`; returns the count. Throws on the first bad path (naming the path, never a token). */
export async function writeProjectFiles(dir, files) {
  let count = 0;
  for (const [relative, text] of Object.entries(files)) {
    const problem = projectPathProblem(relative);
    if (problem) throw new Error(`project file "${relative.slice(0, 120)}" refused: ${problem}`);
    if (typeof text !== 'string') throw new Error(`project file "${relative.slice(0, 120)}" is not text`);
    const target = path.join(dir, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, text, 'utf8');
    count += 1;
  }
  return count;
}

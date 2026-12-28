import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GIT_STATUS_MAX_PATHS, parseGitStatusOutput } from '../git-status.js';
import { workspacePath } from './workspaceFiles.js';

const exec = promisify(execFile);
const relativePath = (path: unknown): path is string => typeof path === 'string' && !!path &&
  !/^[\\/]|[:\0\r\n]|(^|[\\/])\.\.([\\/]|$)/.test(path);

/** No shell, user flags, pathspec expansion, external diff or text conversion. */
export function gitReader(root: string) {
  return async (...args: string[]) => (await exec('git', [
    '--no-pager', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false', ...args,
  ], { cwd: root, windowsHide: true, timeout: 15000, maxBuffer: 16 * 1024 * 1024 })).stdout;
}

export async function workspaceGit(root: string, name: string, args: Record<string, unknown>) {
  const repo = args.repo === undefined ? '.' : args.repo;
  const cwd = relativePath(repo) && await workspacePath(root, repo);
  if (!cwd) throw new Error('Expected a workspace-relative repository');
  const paths = name === 'git_status' ? (args.paths ?? []) : args.path === undefined ? [] : [args.path];
  if (!Array.isArray(paths) || paths.length > GIT_STATUS_MAX_PATHS || !paths.every(relativePath))
    throw new Error('Expected workspace-relative file paths');
  const git = gitReader(cwd);
  try {
    const spec = paths.length ? paths : ['.'];
    if (name === 'git_diff') {
      const head = await git('rev-parse', '--verify', 'HEAD').then(() => ['HEAD'], () => []);
      const diff = await git('diff', '--relative', '--no-ext-diff', '--no-textconv', ...head, '--', ...spec);
      return { ok: true, diff: diff.slice(0, 100_000), truncated: diff.length > 100_000 };
    }
    const status = await git('status', '--short', '--branch', '--', ...spec);
    const { report } = parseGitStatusOutput(status);
    const commits = [];
    for (const path of paths) {
      const row = await git('log', '-1', '--format=%H%x1f%an%x1f%ae%x1f%aI%x1f%s', '--', path).catch(() => '');
      if (!row.trim()) { commits.push({ path, commit: null }); continue; }
      const [sha, author, email, date, subject] = row.trim().split('\x1f');
      const onUpstream = report.upstream && sha ?
        await git('merge-base', '--is-ancestor', sha, '@{u}').then(() => true, () => false) : null;
      commits.push({ path, sha, author, email, date, subject, onUpstream });
    }
    return { ok: true, ...report, commits };
  } catch {
    return { ok: false, status: 'unavailable', error: 'Git read failed or exceeded the workspace limit' };
  }
}

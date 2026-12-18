import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The directory NAMES no repo scanner walks, whatever their parent: build output, dependencies, caches — and
 * `.claude` and `.builderforce`, whose `worktrees/` hold whole agent checkouts of this
 * repo (Claude Code's, and the VS Code agent's per PRD 35 §5.2). A worktree is its own
 * checkout and runs its own guards; walking it from here reports its relative `paths`
 * as this tree's drift.
 *
 * Only UNAMBIGUOUS names live here. `target`, `venv`, `.venv` and `vendor` also name ordinary source
 * directories, so they are decided by `shouldSkipDir` (a marker file) or not skipped at all.
 */
const SKIP_DIR_NAMES = [
  'node_modules', 'dist', 'out', 'build', '.next', '.git', '.vscode-test', 'coverage', '.claude', '.builderforce',
  // Other ecosystems' unambiguous cache directories (Python bytecode, Cloudflare and Turbo caches).
  '__pycache__', '.wrangler', '.turbo',
];

/**
 * Should a walker skip the directory `name` found inside `parentPath`? The shared names, plus the ambiguous names that
 * are build output only when a marker file says so:
 *  - `target` — Rust build output, only beside a `Cargo.toml`;
 *  - `venv` / `.venv` — a Python virtualenv, only when it holds `pyvenv.cfg`.
 * `vendor` is NOT skipped by name: `agent-runtime/vendor/a2ui` and the export-html `vendor/*.js` are tracked source.
 *
 * @param {string} name Directory entry name.
 * @param {string} [parentPath] Absolute path of the directory that contains it; without it ambiguous names are kept.
 */
export function shouldSkipDir(name, parentPath) {
  if (SKIP_DIRS.has(name)) return true;
  if (parentPath === undefined) return false;
  if (name === 'target') return existsSync(join(parentPath, 'Cargo.toml'));
  if (name === 'venv' || name === '.venv') return existsSync(join(parentPath, name, 'pyvenv.cfg'));
  return false;
}

/** A name set that also knows the marker rules: `collectSourceFiles` asks `skips(name, parentPath)` when it is given one. */
class SharedSkipDirs extends Set {
  /** @param {string} name @param {string} [parentPath] */
  skips(name, parentPath) {
    return shouldSkipDir(name, parentPath);
  }

  /** The same rules plus extra unambiguous names, for a walker with its own cache dirs (`.vercel`, `__tests__`). */
  extend(...names) {
    const extended = new SharedSkipDirs(this);
    for (const name of names) extended.add(name);
    return extended;
  }
}

/**
 * THE shared skip list. Pass it as `skipDirs` to `collectSourceFiles` / `listRepoFiles` / `walkFiles` and the marker
 * rules of `shouldSkipDir` apply too; `.has(name)` answers for the unambiguous names only.
 */
export const SKIP_DIRS = new SharedSkipDirs(SKIP_DIR_NAMES);

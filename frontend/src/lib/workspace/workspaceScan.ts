/**
 * `/scan` and `/scan-fix` over a WEB workspace: the shared ESLint step and coverage lines (`lintProjectsLines`,
 * `coverageSummaryLines` in `@builderforce/composer-commands` — the ones the editor's scan runs), with ESLint run in the
 * in-browser runtime (`workspaceEslint.ts`) and the files read through the workspace store.
 *
 * What the page cannot run is SAID, never skipped: a workspace with no installed ESLint answers so (`missing`), and the
 * Visualizer review (findings, line coverage, test cases) is the desktop app's — the reply says it was not run here.
 *
 * `/scan-fix` writes through the runtime's shell, which saves the files ESLint changed back to the store (and tells the
 * editor), then rechecks read-only so "cleared" is measured, not assumed.
 */
import { runScanAction } from '@builderforce/agent-tools/prefetch';
import { storeScanSource } from './storeScanSource';
import type { ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import { coverageSummaryLines, isEslintConfigPath, LINT_TIMEOUT_MS, lintProjectsLines, SCAN_FORMATTER_SOURCE } from '@builderforce/composer-commands';
import type { ShellCapability } from '@builderforce/agent-tools';
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import type { WebScanText } from '@/lib/brain/composerCommands/webWorkspaceCommandText';
import { notifyWorkspaceFilesChanged } from '@/lib/workspaceFileEvents';
import { eslintRunner, SCAN_FORMATTER_PATH } from './workspaceEslint';
import { isGeneratedPath } from './generatedPaths';
import { readStoreFiles } from './readStoreFiles';
import { storePath } from './composerWorkspacePort';
import type { WorkspaceFileStore } from './workspaceFileStore';

const COVERAGE_SUMMARY = 'coverage-summary.json';

/** Scans in flight, by workspace: a second `/scan` of the same app is refused (`text.busy`) instead of racing the first's writes. */
const active = new Set<string>();

/** The folders (workspace-relative, `.` for the root) that hold an ESLint config, sorted; the root when none does. */
export function eslintProjects(paths: readonly string[]): string[] {
  const dirs = new Set<string>();
  for (const raw of paths) {
    const path = storePath(raw);
    if (isGeneratedPath(path) || !isEslintConfigPath(path)) continue;
    const slash = path.lastIndexOf('/');
    dirs.add(slash < 0 ? '.' : path.slice(0, slash));
  }
  return dirs.size > 0 ? [...dirs].sort() : ['.'];
}

/** The nested projects of `project`, relative to it (each has its own run, so this one ignores them). */
export function nestedProjects(project: string, projects: readonly string[]): string[] {
  const prefix = project === '.' ? '' : `${project}/`;
  return projects.filter((other) => other !== project && other.startsWith(prefix)).map((other) => other.slice(prefix.length));
}

export interface WorkspaceScanDeps {
  store: WorkspaceFileStore;
  /** The app's display name: the root project is labelled with it, not `.`. */
  name: string;
  text: WebScanText;
  /** `/scan-fix`: apply ESLint's fixes, then recheck. */
  fix: boolean;
  /** The shell ESLint runs in. Default: the page's in-browser runtime, loaded when a scan is first run. */
  shell?: () => Promise<ShellCapability>;
}

/**
 * Put the shared reduced formatter into the LIVE runtime at its generated path, before each ESLint run. Written into the
 * runtime itself (not mounted from the store), so it is there whether the workspace was freshly mounted or is held by
 * another command or a running dev server; it is a generated path, so it is never saved back to the workspace.
 */
export function writeScanFormatter(runtime: Pick<PreviewRuntime, 'fs'>): void {
  const file = `/${SCAN_FORMATTER_PATH}`;
  // Already there with the same content (an earlier scan on this mount): nothing to write.
  if (runtime.fs.readFile(file) === SCAN_FORMATTER_SOURCE) return;
  runtime.fs.writeFile(file, SCAN_FORMATTER_SOURCE);
}

async function runtimeShell(store: WorkspaceFileStore): Promise<ShellCapability> {
  const { createWorkspaceShell } = await import('@/lib/browserRuntime/workspaceShell');
  return createWorkspaceShell(store, {
    prepare: writeScanFormatter,
    timeoutMs: LINT_TIMEOUT_MS,
    onFilesChanged: (workspaceId, paths) => notifyWorkspaceFilesChanged(workspaceId, paths),
  });
}

export function workspaceScanExecutor({ store, name, text, fix, shell }: WorkspaceScanDeps): ComposerCommandExecutor {
  const key = `${store.kind}:${String(store.id)}`;
  return async (args, context) => {
    if (active.has(key)) return { kind: 'text', tone: 'error', lines: [text.busy] };
    active.add(key);
    // The dispatch's signal: aborted when the surface unmounts (the command row has no cancel control).
    const stop = context?.signal;
    try {
      const findings: string[] = [];
      if (!fix) {
        const result = await runScanAction(args, storeScanSource(store), stop);
        if (Object.keys(args).length || !result.data?.ok) {
          return { kind: 'text', tone: result.data?.ok ? 'info' : 'error', lines: result.text.split('\n') };
        }
        if (result.data.total || result.data.truncated) findings.push(...result.text.split('\n'));
      }
      const entries = (await store.list()).filter((entry) => entry.type !== 'directory');
      const paths = entries.map((entry) => entry.path);
      const projects = eslintProjects(paths);
      const run = eslintRunner({ shell: await (shell ?? (() => runtimeShell(store)))(), ...(stop ? { signal: stop } : {}) });
      const linted = await lintProjectsLines({
        text, projects, fix, ...(stop ? { signal: stop } : {}),
        run: (project, applyFix) => run(project, applyFix, nestedProjects(project, projects)),
        where: (project) => (project === '.' ? name : project),
        relative: (file) => storePath(file),
        // Every edit the web editor makes is already in the store: nothing is held back for ESLint to overwrite.
        hasUnsavedChanges: () => false,
      });
      if (linted.refused !== undefined) return { kind: 'text', tone: 'error', lines: [linted.refused] };
      const summaries = await readStoreFiles(store, (path) => !isGeneratedPath(path) && (path === COVERAGE_SUMMARY || path.endsWith(`/${COVERAGE_SUMMARY}`)));
      const coverage = coverageSummaryLines(text, [
        ...Object.entries(summaries.files).map(([name, raw]) => ({ name, raw: raw as string | undefined })),
        ...summaries.unreadable.map((name) => ({ name, raw: undefined })),
      ]);
      return {
        kind: 'text',
        tone: 'info',
        lines: [...findings, ...linted.lines, text.unavailable(text.visualizerDesktop), ...coverage],
        ...(linted.offerFix ? { actions: [{ label: text.fixAction, command: '/scan-fix' }] } : {}),
      };
    } finally {
      active.delete(key);
    }
  };
}

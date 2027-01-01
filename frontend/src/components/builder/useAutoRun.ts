// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useEffect, useRef } from 'react';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import type { FileEntry } from '@/lib/types';
import { useWorkspaceCommands, type CommandAddress } from '@/lib/workspace/workspaceCommands';
import type { RunPhase } from './useWorkspaceRun';

/** Long enough to let a burst of agent writes land as one run, short enough to feel immediate. */
const AUTO_RUN_DEBOUNCE_MS = 600;
/** How often a start that waits for the runtime looks again. */
const HELD_RETRY_MS = 5_000;

/**
 * Files a preview can start from. A project without any has nothing to show yet. An
 * application manifest counts: a starter kit keeps its packages in `web/` and `api/`,
 * so the manifest is the only thing at a known path.
 */
const ENTRY_FILES: ReadonlySet<string> = new Set(['package.json', 'index.html', ...MANIFEST_READ_PATHS]);

/** Whether the project has anything a preview could start from. */
export function hasRunnableEntry(files: readonly FileEntry[]): boolean {
  return files.some((f) => f.type === 'file' && ENTRY_FILES.has(f.path));
}

/**
 * Start the preview by itself, so nobody has to find and press a Run button.
 *
 * It runs when the workspace opens and again whenever the project's files
 * change while no preview is live (the agent's first build lands, a fix lands
 * after a failure). A live preview is not restarted: edits reach it through the
 * runtime's hot reload. After a failed or blocked run it waits for the files to
 * change rather than retrying the same broken input in a loop. While `held` says
 * the runtime is used for work that starting would end, it waits for that to be over.
 */
export function useAutoRun({ enabled, files, phase, run, held }: {
  enabled: boolean;
  files: FileEntry[];
  phase: RunPhase;
  run: () => Promise<void>;
  /** Stable: a function of a module. */
  held?: () => boolean;
}): void {
  // The files a run was last attempted with. Read after the run settles, because
  // a run can itself add files (fetched or restored scaffold) and that must not
  // count as a change worth another attempt.
  const attemptedRef = useRef<FileEntry[] | null>(null);
  // Canvas updates can replace the callback faster than the debounce. Only
  // changes to the files or run state should postpone startup.
  const runRef = useRef(run);
  useEffect(() => { runRef.current = run; }, [run]);
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    if (!enabled || phase === 'starting' || phase === 'live') return undefined;
    if (attemptedRef.current === files || !hasRunnableEntry(files)) return undefined;
    let timer = 0;
    const start = () => {
      if (held?.()) { timer = window.setTimeout(start, HELD_RETRY_MS); return; }
      attemptedRef.current = files;
      void runRef.current().finally(() => { attemptedRef.current = filesRef.current; });
    };
    timer = window.setTimeout(start, AUTO_RUN_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [enabled, files, phase, held]);
}

/**
 * Start the preview when a surface around the workspace asks (`{ type: 'run' }`): an agent needs the app up. The auto-run
 * does not start an app that was stopped, or that failed with these same files; this does. One that is up is left alone, and
 * one with nothing to start from says so to who asked.
 */
export function useRunOnCommand({ address, runnable, phase, run }: {
  address: CommandAddress;
  /** It has a live preview, and files one can start from. */
  runnable: boolean;
  phase: RunPhase;
  run: () => Promise<void>;
}): void {
  useWorkspaceCommands(address, (command) => {
    if (command.type !== 'run' || phase === 'starting' || phase === 'live') return;
    if (runnable) void run();
    else command.nothingToRun?.();
  });
}

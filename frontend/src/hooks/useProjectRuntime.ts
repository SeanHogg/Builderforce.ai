// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useState } from 'react';
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import type { RuntimeState } from '@/lib/types';
import { useErrorText } from '@/i18n/useErrorMessage';
// Every process is tracked: when a browser run takes the runtime, the workspace's stop with it.
import { bootSharedPreviewRuntime, onWorkspaceRevoked, replaceProjectFiles, trackWorkspaceProcess } from '@/lib/browserRuntime/previewRuntime';

/** A dev server that was up has ended. */
export interface DevServerExit {
  /** Its exit code and output, as the error a start that failed rejects with. */
  error: Error;
  /** It was stopped because another run took the runtime: nothing went wrong in it. */
  taken: boolean;
}

/** Pipe a process's output to `onOutput` (if any) without holding the stream open. */
function forward(output: ReadableStream<string>, onOutput?: (data: string) => void): void {
  if (!onOutput) return;
  void output.pipeTo(new WritableStream({ write: (data) => onOutput(data) }));
}

/**
 * The project's Node environment in the browser — our own runtime, the same
 * instance the instant preview runs on: write files, `npm install`, run the
 * project's dev server, and give the terminal a shell. Every process runs on
 * the isolated preview origin (see `previewRuntime.ts`).
 */
export function useProjectRuntime(projectId: string = 'workspace') {
  const [state, setState] = useState<RuntimeState>({ status: 'idle' });
  const errorText = useErrorText();

  const runtime = useCallback(async (): Promise<PreviewRuntime> => {
    setState((current) => (current.status === 'ready' ? current : { status: 'booting' }));
    try {
      const booted = await bootSharedPreviewRuntime(undefined, projectId);
      setState((current) => (current.status === 'ready' ? current : { status: 'ready' }));
      return booted;
    } catch (error) {
      setState({ status: 'error', error: errorText(error) });
      throw error;
    }
  }, [errorText, projectId]);

  const mountFiles = useCallback(async (files: Record<string, string>) => {
    replaceProjectFiles(await runtime(), files, projectId);
  }, [runtime, projectId]);

  /** Run a command to completion; resolves with its exit code. */
  const runCommandAndWait = useCallback(async (command: string, args: string[], onOutput?: (data: string) => void): Promise<number> => {
    const process = trackWorkspaceProcess((await runtime()).run(command, args));
    forward(process.combinedOutput, onOutput);
    return process.wait();
  }, [runtime]);

  /**
   * `npm run dev`, resolving with the URL to preview once the server listens.
   * Rejects with the output when the script exits before it is ready, so the
   * caller can show (and the agent can read) why. `onExit` hears one that ends after that.
   */
  const startDevServer = useCallback(async (onOutput?: (data: string) => void, onExit?: (exit: DevServerExit) => void): Promise<string> => {
    const booted = await runtime();
    return new Promise<string>((resolve, reject) => {
      let output = '';
      let ready = false;
      const stop = booted.onServerListening(({ url }) => {
        ready = true;
        stop();
        setState((current) => ({ ...current, url }));
        resolve(url);
      });
      const process = trackWorkspaceProcess(booted.run('npm', ['run', 'dev']));
      forward(process.combinedOutput, (data) => { output += data; onOutput?.(data); });
      let taken = false;
      const offRevoked = onWorkspaceRevoked(() => { taken = true; });
      void process.wait().then((code) => {
        offRevoked();
        const error = new Error(`Dev server exited with code ${code}. output:\n${output}`);
        if (ready) {
          setState((current) => ({ ...current, url: undefined }));
          onExit?.({ error, taken });
          return;
        }
        stop();
        reject(error);
      });
    });
  }, [runtime]);

  /** Push one edit into the running project. A no-op until the runtime has booted. */
  const writeFile = useCallback(async (path: string, contents: string): Promise<void> => {
    if (state.status !== 'ready') return;
    (await runtime()).fs.writeFile(path, contents);
  }, [runtime, state.status]);

  /** A `bfsh` shell for the terminal; resolves with the writer its keystrokes go to. */
  const startShell = useCallback(async (onOutput?: (data: string) => void, size?: { cols: number; rows: number }) => {
    const shell = trackWorkspaceProcess((await runtime()).run('bfsh', { terminal: size ?? { cols: 80, rows: 24 } }));
    forward(shell.combinedOutput, onOutput);
    return shell.stdin.getWriter();
  }, [runtime]);

  return { state, mountFiles, runCommandAndWait, startDevServer, writeFile, startShell };
}

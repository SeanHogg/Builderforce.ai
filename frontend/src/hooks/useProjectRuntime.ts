// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import type { RuntimeState } from '@/lib/types';
import { useErrorText } from '@/i18n/useErrorMessage';
// Every process is tracked: when a browser run takes the runtime, the workspace's stop with it.
import { bootSharedPreviewRuntime, onWorkspaceRevoked, replaceProjectFiles, trackWorkspaceProcess } from '@/lib/browserRuntime/previewRuntime';
import { RuntimeTaken } from '@/lib/browserRuntime/runtimeErrors';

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

  /** The runtime holds this project's files. Not any more once something else took it. */
  const mounted = useRef(false);
  useEffect(() => onWorkspaceRevoked(() => { mounted.current = false; }), []);

  const mountFiles = useCallback(async (files: Record<string, string>) => {
    replaceProjectFiles(await runtime(), files, projectId);
    mounted.current = true;
  }, [runtime, projectId]);

  /** The runtime, while it still holds the mounted files. Asking for it again would take it back from who has it now. */
  const mountedRuntime = useCallback(async (): Promise<PreviewRuntime> => {
    if (!mounted.current) throw new RuntimeTaken();
    return runtime();
  }, [runtime]);

  /** Run a command on the mounted files to completion; resolves with its exit code. Rejects with {@link RuntimeTaken} when it was ended for another run. */
  const runCommandAndWait = useCallback(async (command: string, args: string[], onOutput?: (data: string) => void): Promise<number> => {
    const process = trackWorkspaceProcess((await mountedRuntime()).run(command, args));
    forward(process.combinedOutput, onOutput);
    const code = await process.wait();
    if (!mounted.current) throw new RuntimeTaken();
    return code;
  }, [mountedRuntime]);

  /**
   * `npm run dev` on the mounted files, resolving with the URL to preview once the server listens.
   * Rejects with the output when the script exits before it is ready, so the
   * caller can show (and the agent can read) why, or with {@link RuntimeTaken} when it was
   * ended for another run. `onExit` hears one that ends after that.
   */
  const startDevServer = useCallback(async (onOutput?: (data: string) => void, onExit?: (exit: DevServerExit) => void): Promise<string> => {
    const booted = await mountedRuntime();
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
        reject(taken ? new RuntimeTaken() : error);
      });
    });
  }, [mountedRuntime]);

  /** Push one edit into the running project. A no-op while the runtime does not hold its files: an edit never takes the runtime. */
  const writeFile = useCallback(async (path: string, contents: string): Promise<void> => {
    if (!mounted.current) return;
    (await runtime()).fs.writeFile(path, contents);
  }, [runtime]);

  /** A `bfsh` shell for the terminal; resolves with the writer its keystrokes go to. */
  const startShell = useCallback(async (onOutput?: (data: string) => void, size?: { cols: number; rows: number }) => {
    const shell = trackWorkspaceProcess((await runtime()).run('bfsh', { terminal: size ?? { cols: 80, rows: 24 } }));
    forward(shell.combinedOutput, onOutput);
    return shell.stdin.getWriter();
  }, [runtime]);

  return { state, mountFiles, runCommandAndWait, startDevServer, writeFile, startShell };
}

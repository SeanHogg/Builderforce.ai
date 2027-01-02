// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useRef } from 'react';
import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import {
  bootSharedPreviewRuntime,
  onWorkspaceRevoked,
  replaceProjectFiles,
  sharedPreviewRuntimeOwner,
  WORKSPACE_OWNER,
} from '@/lib/browserRuntime/previewRuntime';
import { RuntimeInUse } from '@/lib/browserRuntime/runtimeErrors';
import { isChunkLoadError } from '@/lib/chunkErrorRecovery';

export type InstantPreviewResult =
  | { kind: 'ready'; url: string }
  /** The project needs the full dev environment; `reason` is the runtime's own words. */
  | { kind: 'declined'; reason: string };

/**
 * The canvas's instant preview: the project served straight from memory by our
 * own in-browser runtime. No `npm install` and no dev server,
 * and edits reload the preview on their own.
 *
 * It serves Vite (React, Vue, Svelte), Create React App and static projects. For
 * anything else (a Node server, say) `start` declines with a reason and the
 * caller runs the project's own `npm run dev` on the same runtime instead. Until
 * the next `start`, `write` keeps the preview in step with edits; it reports
 * `false` when the instant preview is not the one showing. `onRevoked` hears that
 * the preview showing was taken down: something else has the runtime now.
 */
export function useInstantPreview(projectId: string = 'workspace', onRevoked?: () => void) {
  const activeRef = useRef<PreviewRuntime | null>(null);
  const onRevokedRef = useRef(onRevoked);
  useEffect(() => { onRevokedRef.current = onRevoked; }, [onRevoked]);

  // Another owner took the runtime: its files are no longer ours to write, and its address shows theirs.
  useEffect(() => onWorkspaceRevoked(() => {
    if (!activeRef.current) return;
    activeRef.current = null;
    onRevokedRef.current?.();
  }), []);

  const start = useCallback(async (files: Record<string, string>): Promise<InstantPreviewResult> => {
    activeRef.current = null;
    let runtime: PreviewRuntime;
    try {
      runtime = await bootSharedPreviewRuntime(undefined, projectId);
    } catch (error) {
      // A chunk of an earlier deploy is not "this project needs the full dev environment": the run's catch hands it to
      // the ONE chunk recovery (`staleClient.ts`) instead of retrying on the same stale build.
      // Nor is a runtime an agent works in: the full environment would ask for the same one.
      if (isChunkLoadError(error) || error instanceof RuntimeInUse) throw error;
      return { kind: 'declined', reason: error instanceof Error ? error.message : String(error) };
    }
    replaceProjectFiles(runtime, files, projectId);
    const profile = runtime.profile();
    if (!profile.supported) return { kind: 'declined', reason: profile.reason ?? '' };
    activeRef.current = runtime;
    return { kind: 'ready', url: runtime.url };
  }, [projectId]);

  const write = useCallback((path: string, contents: string): boolean => {
    const runtime = activeRef.current;
    if (!runtime) return false;
    // Never write over another owner's files (a browser run holding the runtime).
    const holder = sharedPreviewRuntimeOwner();
    if (holder !== null && holder !== WORKSPACE_OWNER.id) return false;
    runtime.fs.writeFile(path, contents);
    return true;
  }, []);

  return { start, write };
}

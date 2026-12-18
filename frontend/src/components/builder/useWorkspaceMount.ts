// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useRef, type Dispatch, type SetStateAction } from 'react';
import { repairScaffold, type ScaffoldRestoreReason } from '@/lib/scaffoldRepair';
import { hashString } from '@/lib/hashString';
import { recordedWorkspaceFileFailure } from './workspaceFileFailure';
import type { RunLog } from '@/lib/runLog';
import { bootSharedPreviewRuntime } from '@/lib/browserRuntime/previewRuntime';
import { installOrRestore, installSnapshotKey } from '@/lib/browserRuntime/installSnapshots';
import type { FileEntry } from '@/lib/types';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import type { ProjectModality } from '@/lib/modality';

const SCAFFOLD_RESTORE_LOG_KEY: Record<ScaffoldRestoreReason, string> = {
  empty: 'scaffoldRestoredEmpty',
  corrupt: 'scaffoldRestoredCorrupt',
  retired: 'scaffoldRestoredRetired',
};

export interface WorkspaceMountArgs {
  store: WorkspaceFileStore;
  modality: ProjectModality;
  files: FileEntry[];
  setFiles: Dispatch<SetStateAction<FileEntry[]>>;
  fileContents: Record<string, string>;
  setFileContents: Dispatch<SetStateAction<Record<string, string>>>;
  runCommandAndWait: (command: string, args: string[], onOutput?: (data: string) => void) => Promise<number>;
}

/**
 * What Run, Check and the publish build all mount: the project's contents gathered and
 * scaffold-repaired, and the install that must precede a run. One place, so the three agree.
 */
export function useWorkspaceMount({ store, modality, files, setFiles, fileContents, setFileContents, runCommandAndWait }: WorkspaceMountArgs) {
  // package.json hash of the last successful npm install in this runtime session,
  // so Run/Check/Build can skip a redundant install when dependencies are unchanged.
  const lastInstallHashRef = useRef<string | null>(null);

  /**
   * Assemble the path→content map to mount into the runtime: the project's
   * current contents (fetching any not yet loaded into state) plus the starter
   * scaffold for any missing/empty required file. Returns null if a present
   * package.json is invalid JSON.
   *
   * A scaffold file that has to be substituted is also SAVED back to the project,
   * so a workspace the server never seeded does not open blank in the editor and
   * the substitution does not repeat on every run. Only a path with NO usable
   * content is ever written, so real work is never overwritten.
   */
  const assembleMountContents = useCallback(async (onLog?: RunLog): Promise<Record<string, string> | null> => {
    const allContents: Record<string, string> = { ...fileContents };
    const unfetched = files.filter(f => f.type === 'file' && !(f.path in allContents));
    if (unfetched.length > 0) {
      const fetched: Record<string, string> = {};
      await Promise.all(unfetched.map(async (f) => {
        try {
          const content = await store.read(f.path);
          allContents[f.path] = content;
          fetched[f.path] = content;
        } catch (error) {
          onLog?.error('fileFetchFailed', { path: f.path });
          // A fixed label and a path-free error: the report goes to the product Quality ingest, so it carries no workspace path.
          recordedWorkspaceFileFailure('Fetching a workspace file')(error);
        }
      }));
      // Persist only real project data (never the run-only defaults below).
      if (Object.keys(fetched).length > 0) {
        setFileContents(prev => ({ ...prev, ...fetched }));
        setFiles(prev => {
          const have = new Set(prev.map(f => f.path));
          const add = Object.keys(fetched)
            .filter(p => !have.has(p))
            .map(path => ({ path, content: fetched[path], type: 'file' as const }));
          return add.length > 0 ? [...prev, ...add] : prev;
        });
      }
    }

    // Repair the scaffold: fill empty files AND replace structurally cross-wired
    // ones (another file's content written to this path). Shared pure helper so
    // Run, Check and the publish build agree and the logic is unit-tested.
    const { repaired: mount, restored } = repairScaffold(allContents, modality);
    if (restored.length > 0) {
      for (const { path, reason } of restored) {
        onLog?.warn(SCAFFOLD_RESTORE_LOG_KEY[reason], { path });
      }
      const restoredMap = Object.fromEntries(restored.map(({ path }) => [path, mount[path]!]));
      setFileContents(prev => ({ ...prev, ...restoredMap }));
      setFiles(prev => {
        const have = new Set(prev.map(f => f.path));
        const add = Object.keys(restoredMap)
          .filter(p => !have.has(p))
          .map(path => ({ path, content: restoredMap[path]!, type: 'file' as const }));
        return add.length > 0 ? [...prev, ...add] : prev;
      });
      // Best-effort: a save failure (offline, 503) must never block the run —
      // the mount already has the content either way.
      await Promise.all(
        Object.entries(restoredMap).map(([path, content]) =>
          store.write(path, content).catch(recordedWorkspaceFileFailure('Restoring a workspace file')),
        ),
      );
    }
    if (mount['package.json']) {
      try {
        JSON.parse(mount['package.json']);
      } catch {
        onLog?.error('invalidPackageJson');
        return null;
      }
    }
    return mount;
  }, [fileContents, files, store, modality, setFiles, setFileContents]);

  /**
   * Run `npm install` only when package.json changed since the last install in
   * this runtime session (the shared runtime keeps node_modules across runs), and
   * not even then when this browser kept the install from an earlier visit
   * (`installSnapshots.ts`). Returns the install exit code (0 when skipped).
   */
  const ensureInstalled = useCallback(async (
    mount: Record<string, string>,
    onOutput?: (data: string) => void,
    onLog?: RunLog,
  ): Promise<number> => {
    if (!mount['package.json']) return 0;
    const hash = hashString(mount['package.json']);
    if (lastInstallHashRef.current === hash) {
      onLog?.ok('depsUnchanged');
      return 0;
    }
    const code = await installOrRestore({
      runtime: bootSharedPreviewRuntime,
      key: installSnapshotKey(store.id, mount),
      install: () => runCommandAndWait('npm', ['install'], onOutput),
      onRestored: () => onLog?.ok('depsRestored'),
    });
    if (code === 0) lastInstallHashRef.current = hash;
    return code;
  }, [runCommandAndWait, store.id]);

  return { assembleMountContents, ensureInstalled };
}

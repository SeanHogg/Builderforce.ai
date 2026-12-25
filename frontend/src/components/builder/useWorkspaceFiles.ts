// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { scaffoldForModality, isScaffoldPath } from '@builderforce/ide-templates';
import { validateFileContentForPath } from '@builderforce/ide-file-contract';
import { ApiRequestError } from '@/lib/apiClient';
import { datasetNameForPath, looksLikeDatasetPath, parseJsonlDataset } from '@/lib/datasetFromFile';
import { importCanvasDataset } from '@/lib/modelStudio/webModelStudioClient';
import { recordedWorkspaceFileFailure } from './workspaceFileFailure';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { subscribeWorkspaceFiles } from '@/lib/workspaceFileEvents';
import type { RunLog } from '@/lib/runLog';
import type { FileEntry } from '@/lib/types';
import type { ProjectModality } from '@/lib/modality';

type WriteResult = { ok: true } | { ok: false; reason: string };

/**
 * The project's files as the editor sees them: which are open, which is active,
 * and every way a file changes — typed in the editor, created or deleted in the
 * tree, written by the docked Brain, or written from the board — each one saved,
 * pushed into the running preview, and refused when structurally invalid.
 *
 * The file list and contents are the HOST's state (the run pipeline reads them
 * too); this hook owns the editor's view of them and the writes.
 */
export function useWorkspaceFiles({ store, modality, setFiles, fileContents, setFileContents, previewUrl, writePreviewFile, refLog, onOpenInEditor }: {
  /** Where the files live — a durable project, or this browser. */
  store: WorkspaceFileStore;
  modality: ProjectModality;
  setFiles: Dispatch<SetStateAction<FileEntry[]>>;
  fileContents: Record<string, string>;
  setFileContents: Dispatch<SetStateAction<Record<string, string>>>;
  previewUrl: string | undefined;
  writePreviewFile: (path: string, contents: string) => Promise<void>;
  refLog: RunLog;
  /** Bring the editor forward (a file was opened from the tree). */
  onOpenInEditor: () => void;
}) {
  const [openFiles, setOpenFiles] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState<string | undefined>();
  // Bumped when a corpus is registered from outside the Train panel (the Brain
  // writing a .jsonl into the workspace), so the dataset picker re-reads.
  const [datasetsRegistered, setDatasetsRegistered] = useState(0);

  /** Best-effort: a running preview picks the edit up without a restart. */
  const pushToPreview = useCallback((path: string, contents: string) => {
    if (previewUrl) writePreviewFile(path, contents).catch(() => { /* best-effort */ });
  }, [previewUrl, writePreviewFile]);

  const refreshFiles = useCallback(async () => {
    try {
      setFiles(await store.list());
    } catch { /* silent */ }
  }, [store, setFiles]);

  const openFile = useCallback(async (path: string) => {
    onOpenInEditor();
    if (fileContents[path] !== undefined) {
      setActiveFile(path);
      setOpenFiles(prev => (prev.includes(path) ? prev : [...prev, path]));
      return;
    }
    try {
      const content = await store.read(path);
      setFileContents(prev => ({ ...prev, [path]: content }));
      setOpenFiles(prev => (prev.includes(path) ? prev : [...prev, path]));
      setActiveFile(path);
    } catch (e) {
      // Do NOT cache '' on failure: that poisons fileContents so the cached
      // branch above short-circuits every future open and the file shows blank
      // forever. Leave the path uncached so the next click re-fetches; still
      // open the tab so the user sees something happened.
      // A fixed label and a path-free error: the report goes to the product Quality ingest, so it carries no workspace path.
      recordedWorkspaceFileFailure('Loading a workspace file')(e);
      refLog.error('fileLoadFailed', { path });
      setOpenFiles(prev => (prev.includes(path) ? prev : [...prev, path]));
      setActiveFile(path);
    }
  }, [fileContents, store, refLog, onOpenInEditor, setFileContents]);

  const closeTab = useCallback((path: string) => {
    setOpenFiles(prev => {
      const next = prev.filter(f => f !== path);
      if (activeFile === path) setActiveFile(next[next.length - 1]);
      return next;
    });
  }, [activeFile]);

  const editActiveFile = useCallback(async (value: string) => {
    if (!activeFile) return;
    // Always reflect the keystroke locally (never lose typing).
    setFileContents(prev => ({ ...prev, [activeFile]: value }));
    // But NEVER PERSIST structurally-invalid content — the same guard the Brain's
    // writes use, so a cross-wired write (HTML landing in package.json) is never
    // saved and never breaks the preview [1315]. Someone mid-way through typing
    // an invalid JSON state just defers the save until it parses.
    if (!validateFileContentForPath(activeFile, value).ok) return;
    pushToPreview(activeFile, value);
    try {
      await store.write(activeFile, value);
    } catch (e) {
      recordedWorkspaceFileFailure('Saving a workspace file')(e);
    }
  }, [activeFile, store, pushToPreview, setFileContents]);

  const createFile = useCallback(async (path: string) => {
    // Creating a file posts an EMPTY body by construction — which is exactly the
    // 0-byte write the API refuses at a scaffold path. At such a path "create"
    // means "restore the starter file", so seed the template content instead.
    const seed = isScaffoldPath(path) ? (scaffoldForModality(modality)?.[path] ?? '') : '';
    try {
      await store.write(path, seed);
      setFiles(prev => [...prev, { path, content: seed, type: 'file' }]);
      setFileContents(prev => ({ ...prev, [path]: seed }));
      void openFile(path);
    } catch (e) {
      recordedWorkspaceFileFailure('Creating a workspace file')(e);
    }
    await refreshFiles();
  }, [store, openFile, modality, refreshFiles, setFiles, setFileContents]);

  const removeFile = useCallback(async (path: string) => {
    try {
      await store.remove(path);
      setFiles(prev => prev.filter(f => f.path !== path));
      closeTab(path);
    } catch (e) {
      recordedWorkspaceFileFailure('Deleting a workspace file')(e);
    }
    await refreshFiles();
  }, [store, closeTab, refreshFiles, setFiles]);

  /**
   * A file was written from the BOARD (the canvas build tools write over the API
   * whether or not this workspace is mounted). Without this the editor would keep
   * showing the pre-edit buffer — and the next manual save would write the stale
   * text back over the agent's work. Re-reads the changed files, refreshes the
   * tree, and pushes them into the running preview.
   */
  useEffect(() => subscribeWorkspaceFiles((workspaceId, paths) => {
    if (workspaceId !== store.id) return;
    void refreshFiles();
    for (const path of paths) {
      void store.read(path)
        .then((content) => {
          setFileContents((prev) => (prev[path] === content ? prev : { ...prev, [path]: content }));
          pushToPreview(path, content);
        })
        .catch(() => { /* the file may have been deleted between write and read */ });
    }
  }), [store, refreshFiles, pushToPreview, setFileContents]);

  /** The Brain's whole-file write into the open file. */
  const applyCodeToActiveFile = useCallback((code: string): WriteResult => {
    if (!activeFile) return { ok: false, reason: 'No file is open in the editor.' };
    const valid = validateFileContentForPath(activeFile, code);
    if (!valid.ok) { console.error(valid.reason); return valid; }
    setFileContents(prev => ({ ...prev, [activeFile]: code }));
    pushToPreview(activeFile, code);
    store.write(activeFile, code).catch(recordedWorkspaceFileFailure('Saving a workspace file'));
    return { ok: true };
  }, [activeFile, store, pushToPreview, setFileContents]);

  /** The Brain's new-file write; opens the file once it is saved. */
  const createProjectFile = useCallback((path: string, content: string): WriteResult => {
    const valid = validateFileContentForPath(path, content);
    if (!valid.ok) { console.error(valid.reason); return valid; }
    setFileContents(prev => ({ ...prev, [path]: content }));
    pushToPreview(path, content);
    store.write(path, content)
      .then(() => {
        // A corpus written as a FILE must also become a registered dataset, or a
        // `data/train.jsonl` the Brain produced is invisible to the fine-tune
        // picker. Strictly detected, and best-effort: a registration failure must
        // never lose the file the user just got. Datasets are a durable project's,
        // so a workspace held in this browser keeps the file and registers nothing.
        const storageProjectId = store.id;
        if (typeof storageProjectId === 'number' && looksLikeDatasetPath(path)) {
          const examples = parseJsonlDataset(content);
          if (examples && examples.length > 0) {
            importCanvasDataset({
              projectId: storageProjectId,
              name: datasetNameForPath(path),
              examples,
              capabilityPrompt: `Written into the workspace as ${path}`,
            })
              .then(() => setDatasetsRegistered((n) => n + 1))
              .catch((e: unknown) => {
                recordedWorkspaceFileFailure('Registering a created workspace file as a dataset')(e);
                // The file is kept; say why it is not in the dataset picker.
                refLog.error(e instanceof ApiRequestError && e.code === 'invalid_group' ? 'datasetGroupInvalid' : 'datasetNotRegistered', { path });
              });
          }
        }
        void refreshFiles();
        if (!openFiles.includes(path)) {
          setOpenFiles(prev => [...prev, path]);
          setActiveFile(path);
        }
      })
      .catch(recordedWorkspaceFileFailure('Creating a workspace file'));
    return { ok: true };
  }, [store, refreshFiles, openFiles, pushToPreview, setFileContents, refLog]);

  return {
    openFiles,
    activeFile,
    setActiveFile,
    openFile,
    closeTab,
    editActiveFile,
    createFile,
    removeFile,
    refreshFiles,
    applyCodeToActiveFile,
    createProjectFile,
    datasetsRegistered,
  };
}

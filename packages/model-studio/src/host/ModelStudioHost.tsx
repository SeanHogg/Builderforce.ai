/**
 * What a host gives the Model Studio — the ONLY way a Studio component reaches anything outside
 * this package. The web workspace and the VS Code webview (and so Synapse) each build one
 * `ModelStudioHost` and mount the SAME components under `<ModelStudioHostProvider>`.
 *
 *  - `client`  the typed API client over the host's authenticated transport.
 *  - `t`       the host's translation function, called with FULL dotted keys (`aiTraining.title`);
 *              next-intl on the web, use-intl over the same catalogs in the webview.
 *  - `engines` every engine construction (MAINT-G042): the training Web Worker, the Mamba engines,
 *              the on-device benchmark. A host creates them; a component never `new`s one.
 *  - `ui`      the host's design-system primitives (Select, Button, …), so a Studio panel looks native.
 *  - `slots`   host-only sub-panels (the Python training import needs the browser runtime; the
 *              Hugging Face publish form) — absent slots render nothing.
 *  - `datasetSources`  sources only this host can read (VSIX: Teach recordings → DatasetRow).
 */
import { createContext, useCallback, useContext, useMemo, type ComponentType, type ReactNode } from 'react';
import { StudioError, studioErrorKey } from '../studioError';
import type { ArtifactManifest, DatasetRow } from '@builderforce/model-artifact';
import { hasMinRole, type TenantRoleName } from '@builderforce/tenant-role';
import type { ModelStudioClient } from '../client';
import type { StudioUiKit } from './uiKit';
import type { StudioEngines } from './engines';

export type StudioTranslationValues = Record<string, string | number | Date>;

/** A translation function over full dotted keys. */
export type StudioTranslate = (key: string, values?: StudioTranslationValues) => string;

export interface StudioFormat {
  number(value: number, options?: Intl.NumberFormatOptions): string;
  dateTime(value: Date | number | string, options?: Intl.DateTimeFormatOptions): string;
}

/**
 * A file the person already chose, written chunk by chunk as a download arrives (a multi-GB model
 * is never held whole). Only `close()` commits it; `abort()` — a digest mismatch, a dropped
 * download, any error — discards it, so a partial file never stands as a success.
 */
export interface SaveTarget {
  write(chunk: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(reason?: unknown): Promise<void>;
}

/**
 * What opening a save target answers: the target; `'cancelled'` when the person dismissed the
 * dialog (nothing to save, nothing to report); `null` when this host cannot stream to disk here
 * (a browser with no save picker), so the Studio may only save a small file, as a Blob.
 */
export type SaveTargetOpening = SaveTarget | 'cancelled' | null;

/**
 * A folder the person chose for a multi-file export (a sharded GGUF, a safetensors set): ONE
 * picker from the click, then every file is created inside it with no further prompt.
 */
export interface SaveFolder {
  /**
   * Create the file at the manifest `path` (`/`-separated; subfolders are created). An unsafe
   * path (`..`, a drive, a backslash — the shared `isSafeArtifactPath` rule) is refused.
   */
  openFile(path: string): Promise<SaveTarget>;
  /** Remove every file this export created (an export that failed leaves nothing behind). */
  discard(): Promise<void>;
  /**
   * The export finished: every file committed. The host forgets the folder, so nothing it
   * discards later (a closed panel, a cleared session) ever removes a completed export. Called
   * once, only after success; never after a failure or an abort (those `discard`).
   */
  finish(): Promise<void>;
}

/** Saving what the Studio downloads: an anchor on the web, the editor's save dialog in VS Code. */
export interface StudioFiles {
  saveBlob(blob: Blob, filename: string): void | Promise<void>;
  /**
   * Open the destination of a large download BEFORE anything is fetched — called from the click
   * itself, so a browser save picker still has the click's user activation: the File System
   * Access picker on the web, the extension host's part-file save in VS Code. `sizeHint` is the
   * expected byte count. Absent ⇒ the host cannot stream (as a `null` answer).
   */
  openSaveTarget?(filename: string, sizeHint?: number): Promise<SaveTargetOpening>;
  /**
   * Open ONE destination folder from the click, for an export with several large files: a
   * browser grants a picker only on a click, so per-file pickers would be refused after the
   * first. `'cancelled'` when dismissed; `null` (or absent) when the host has no folder picker —
   * the Studio then opens a picker per file. The web uses `showDirectoryPicker`; VS Code opens a
   * folder through `showOpenDialog` (folders only) and writes each file through its stream sessions.
   */
  openSaveFolder?(install?: ArtifactManifest): Promise<SaveFolder | 'cancelled' | null>;
  /**
   * Whether `openSaveFolder` has a picker to open, answered without opening it: an export one folder
   * cannot hold is then refused before the person picks one. Absent ⇒ unknown, known only by its answer.
   */
  hasFolderPicker?(): boolean;
  /** The `Content-Disposition` filename of a server-named download, else `fallback` (the web's `lib/download` helper). */
  filenameFromResponse(res: Response, fallback: string): string;
}

/** The state of one panel action (`usePanelTask` on the web). */
export interface StudioTask {
  busy: boolean;
  error: string | null;
  notice: string | null;
  run<T>(action: () => Promise<T>, messages?: { success?: string | ((value: T) => string | undefined); failure?: string }): Promise<T | undefined>;
  fail(message: string): void;
  clear(): void;
}

/** A dataset source only this host can read; its rows are uploaded through the `canvas-import` build. */
export interface HostDatasetSource {
  id: string;
  /** Already translated. */
  label: string;
  description?: string;
  loadRows(): Promise<DatasetRow[]>;
}

export interface StudioSlots {
  /** The browser-runtime Python training import (web runtime services). */
  PythonTrainingImport?: ComponentType<{
    projectId: string | number;
    baseCheckpoint?: ArrayBuffer;
    tokenizerSpec?: unknown;
    baseModelId: string;
    onArtifact: (artifact: import('../engine/protocol').BrowserLoRAArtifact, serviceId: string) => void;
  }>;
  /** Push a published model's export to the Hugging Face Hub. */
  HuggingFacePublish?: ComponentType<{ slug: string; fp16: boolean }>;
}

export interface ModelStudioHost {
  client: ModelStudioClient;
  t: StudioTranslate;
  format: StudioFormat;
  /** A localized message for any thrown value ('' when there is nothing to say, e.g. signed out). */
  errorText(error: unknown): string;
  files: StudioFiles;
  downloadHost?: 'web' | 'vsix';
  engines: StudioEngines;
  ui: StudioUiKit;
  /** The host's panel-task hook; called once per component render, like any hook. */
  usePanelTask(): StudioTask;
  slots?: StudioSlots;
  datasetSources?: readonly HostDatasetSource[];
  /**
   * The person's role in the active workspace (`@builderforce/tenant-role`); absent when the host
   * cannot tell. A Studio action the role cannot do is DISABLED, never hidden ({@link useStudioRoleGate});
   * unknown leaves it enabled, and the server's refusal (`refusingRole`) still says why.
   */
  role?: TenantRoleName;
}

const HostContext = createContext<ModelStudioHost | null>(null);

/**
 * A thrown value as the person reads it: a {@link StudioError} through the catalogs
 * (`modelStudio.errors.<code>`, its `detail` interpolated), anything else through the host's own
 * `errorText`. ONE rule for every host, applied by the provider.
 */
export function studioErrorText(host: Pick<ModelStudioHost, 't' | 'errorText'>): (error: unknown) => string {
  return (error) => (error instanceof StudioError
    ? host.t(studioErrorKey(error), { detail: error.detail ?? '' })
    : host.errorText(error));
}

export function ModelStudioHostProvider({ host, children }: { host: ModelStudioHost; children: ReactNode }) {
  const value = useMemo(() => ({ ...host, errorText: studioErrorText(host) }), [host]);
  return <HostContext.Provider value={value}>{children}</HostContext.Provider>;
}

export function useStudioHost(): ModelStudioHost {
  const host = useContext(HostContext);
  if (!host) throw new Error('Model Studio component rendered outside <ModelStudioHostProvider>.');
  return host;
}

/** What a role gate answers: whether the action is allowed, and the role hint to show (`title`) when it is not. */
export interface StudioRoleGate {
  allowed: boolean;
  hint: string | undefined;
}

/** The role hint per required role: the app's own sentence, worded once (the catalogs' `common.*`). */
const ROLE_HINT_KEYS = { developer: 'common.requiresDeveloperRole' } as const satisfies Partial<Record<TenantRoleName, string>>;

/**
 * Whether the host's role may do an action that needs `required` — the web RoleGate's rule
 * (disable + say which role, never hide) over the port. An unknown role is ALLOWED: the server is
 * the authority, and its 403 still reaches the person as the same sentence.
 */
export function useStudioRoleGate(required: keyof typeof ROLE_HINT_KEYS): StudioRoleGate {
  const { role, t } = useStudioHost();
  const allowed = role === undefined || hasMinRole(role, required);
  return { allowed, hint: allowed ? undefined : t(ROLE_HINT_KEYS[required]) };
}

/**
 * The namespaced translator a component reads, the shape next-intl's `useTranslations(ns)` has:
 * `useStudioT('aiTraining')('title')` → `host.t('aiTraining.title')`.
 */
export function useStudioT(namespace: string): StudioTranslate {
  const { t } = useStudioHost();
  return useCallback((key: string, values?: StudioTranslationValues) => t(`${namespace}.${key}`, values), [t, namespace]);
}

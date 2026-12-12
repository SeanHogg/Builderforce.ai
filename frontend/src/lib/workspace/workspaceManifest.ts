/**
 * `/manifest init` and `/manifest move` over a WEB workspace: the shared executors (`@builderforce/composer-commands`,
 * the ones the editor runs over a folder on disk) bound to a `WorkspaceFileStore` through `composerWorkspacePort.ts`.
 * App detection reads the store's source files (never dependencies or build output); the manifest is written at
 * `.builderforce/builderforce.json` only after the person approves, and a root manifest is moved, never copied over.
 *
 * The editor SHOWS the proposed manifest in a diff view before it asks. The web has no such view, so the proposal is
 * shown in the approval itself (`createManifestPreview`): what the person approves is exactly what is written.
 *
 * One port per RUN (it caches the store's listing for that run), so the executors are made per call.
 */
import { actionExecutor, type ComposerCommandExecutor } from '@seanhogg/builderforce-brain-embedded';
import {
  collectDetectionFiles,
  DETECTION_FILE_LIMITS,
  detectWorkspaceManifest,
  type DetectionEntry,
  type DetectionFileLimits,
  type DetectionFileSource,
  MANIFEST_INIT_ACTION,
  MANIFEST_MOVE_ACTION,
  manifestInitExecutor,
  manifestMoveExecutor,
  type ReadFolderFiles,
  type ShowManifest,
} from '@builderforce/composer-commands';
import type { WebManifestText } from '@/lib/brain/composerCommands/webWorkspaceCommandText';
import { createStoreWorkspacePort, storePath } from './composerWorkspacePort';
import type { WorkspaceFileStore } from './workspaceFileStore';

/**
 * A web workspace as a detection source. The shared selection (`collectDetectionFiles`) decides what is read; a store lists
 * paths without sizes, so a file is read only when the selection asks for its size (and cached for the `read` that follows).
 * The directory index is built once from the listing. Once the total byte cap is spent, no further file is read: its size is
 * reported as over the cap. A file that cannot be read rejects, and the selection reports it.
 */
export async function storeDetectionSource(store: WorkspaceFileStore, limits: Pick<DetectionFileLimits, 'maxTotalBytes'> = DETECTION_FILE_LIMITS): Promise<DetectionFileSource> {
  const children = new Map<string, Map<string, DetectionEntry['kind']>>();
  const known = new Map<string, string | undefined>();
  const addChild = (dir: string, name: string, kind: DetectionEntry['kind']): void => {
    const siblings = children.get(dir) ?? new Map<string, DetectionEntry['kind']>();
    // A file never downgrades a directory of the same name.
    if (siblings.get(name) !== 'directory') siblings.set(name, kind);
    children.set(dir, siblings);
  };
  for (const entry of await store.list()) {
    const path = storePath(entry.path);
    const parts = path.split('/');
    parts.slice(0, -1).forEach((name, index) => addChild(parts.slice(0, index).join('/'), name, 'directory'));
    if (entry.type === 'directory') addChild(parts.slice(0, -1).join('/'), parts[parts.length - 1]!, 'directory');
    else {
      addChild(parts.slice(0, -1).join('/'), parts[parts.length - 1]!, 'file');
      known.set(path, entry.content ? entry.content : undefined);
    }
  }
  const bytes = new TextEncoder();
  const texts = new Map<string, string>();
  let spent = 0;
  const load = async (relative: string): Promise<string> => {
    const cached = texts.get(relative);
    if (cached !== undefined) return cached;
    const text = known.get(relative) ?? await store.read(relative);
    texts.set(relative, text);
    return text;
  };
  return {
    list: async (dir) => [...(children.get(dir) ?? new Map()).entries()].map(([name, kind]) => ({ name, kind })),
    size: async (relative) => {
      if (!known.has(relative)) return undefined;
      // The byte cap is spent: nothing more is fetched, and the selection skips what it cannot count.
      if (spent >= limits.maxTotalBytes) return Number.POSITIVE_INFINITY;
      const length = bytes.encode(await load(relative)).length;
      spent += length;
      return length;
    },
    read: load,
  };
}

/** The most of a proposed manifest the approval quotes; a larger one is cut (the write is still the whole file). */
export const MANIFEST_PREVIEW_CHARS = 4000;

type Confirm = (message: string, approve: string) => Promise<boolean>;

/** The proposed manifest, carried from `show` into the approval that follows it. */
export interface ManifestPreview {
  show: ShowManifest;
  /** `confirm`, with the last shown proposal quoted above the question. */
  confirm(base: Confirm): Confirm;
}

export function createManifestPreview(): ManifestPreview {
  let shown: { title: string; proposed: string } | undefined;
  return {
    show: async (proposed, title) => { shown = { title, proposed }; },
    confirm: (base) => async (message, approve) => {
      const preview = shown;
      shown = undefined;
      if (!preview) return base(message, approve);
      const body = preview.proposed.length > MANIFEST_PREVIEW_CHARS ? `${preview.proposed.slice(0, MANIFEST_PREVIEW_CHARS)}\n…` : preview.proposed;
      return base(`${preview.title}\n\n${body}\n\n${message}`, approve);
    },
  };
}

export interface WorkspaceManifestDeps {
  store: WorkspaceFileStore;
  /** The project's display name (the folder's name in replies). */
  name: string;
  /** The person's approval (the app's `useConfirm`). */
  confirm: Confirm;
  text: WebManifestText;
  /** The web `/launch` is registered beside this command: the reply offers it. */
  offerLaunch?: boolean;
  /** Told of a file detection could not read (reported, never silently dropped). */
  report?: (message: string) => void;
}

export function workspaceManifestExecutor({ store, name, confirm, text, offerLaunch = false, report = (message) => console.warn(message) }: WorkspaceManifestDeps): ComposerCommandExecutor {
  const readFiles: ReadFolderFiles = async () => collectDetectionFiles(await storeDetectionSource(store), (error, path) => {
    report(`[manifest] app detection skipped ${path}: ${error instanceof Error ? error.message : String(error)}`);
  });
  return (args) => {
    const preview = createManifestPreview();
    const port = createStoreWorkspacePort({ store, name, confirm: preview.confirm(confirm) });
    return actionExecutor({
      [MANIFEST_INIT_ACTION]: manifestInitExecutor({ port, text, readFiles, detect: detectWorkspaceManifest, show: preview.show, offerLaunch }),
      [MANIFEST_MOVE_ACTION]: manifestMoveExecutor({ port, text }),
    })(args);
  };
}

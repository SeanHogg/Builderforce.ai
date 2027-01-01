import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { scaffoldForModality } from '@builderforce/ide-templates';
import { composeKit } from '@builderforce/ide-templates/kits';
import { canvasBuildPatch, createCanvasBuild } from '@/lib/canvasBuild';
import { appModalityFor, type BoundCanvasBuild } from '@/lib/canvasBuildTools';
import {
  APP_STARTER_FIELD,
  APP_KIT_FIELD,
  APP_KIT_EXTRAS_FIELD,
  LOCAL_APP_KEY_FIELD,
  boundCanvasBuilds,
  canvasAppLocalKey,
  claimableStarter,
  newAppTakesPrimary,
  newLocalAppKey,
  pendingCardImport,
  primarySessionApp,
  sessionApps,
  withImportStamps,
  withPrimaryApp,
  writtenAppTakesPrimary,
  type SessionApp,
} from '@/lib/canvasSessionApp';
import { DEFAULT_MODALITY, type ProjectModality } from '@/lib/modality';
import { serverFileStore } from '@/lib/workspace/workspaceFileStore';
import { discardLocalWorkspace, readLocalWorkspace, seedLocalWorkspace } from '@/lib/workspace/localFileStore';
import { notifyWorkspaceFilesChanged } from '@/lib/workspaceFileEvents';
import { reportBackgroundFailure } from '@/lib/reportError';
import type { CanvasProposalStage } from '@/domains/canvas/application/CanvasProposalStage';
import type { CreationFlowNode } from '../CreationNode';
import type { CreationNodeData } from '../types';

/**
 * Open the App surface on a Builder object: make it the session's app, then show it.
 *
 * Separate from {@link useCanvasSessionApp} because it is needed EARLIER — the deep-link
 * effect in the session sync opens a build before the board model (and its stage) exists,
 * and opening one needs nothing but the board setter and the surface.
 */
export function useOpenCanvasApp({ setNodes, showApp }: {
  setNodes: Dispatch<SetStateAction<CreationFlowNode[]>>;
  showApp: () => void;
}): (nodeId: string) => void {
  return useCallback((nodeId: string) => {
    setNodes((current) => withPrimaryApp(current, nodeId));
    showApp();
  }, [setNodes, showApp]);
}

export interface CreateAppInput {
  title: string;
  modality: ProjectModality;
  kitId?: string;
  /** Extra kit parts composed with `kitId`. */
  extras?: string[];
  /** A lens's starter, made before anyone named a platform (`APP_STARTER_FIELD`). */
  starter?: boolean;
  /** Aborted when the caller stops waiting — a starter that answers after that is dropped. */
  signal?: AbortSignal;
}

/** A starter that answered when it was no longer wanted (see `createApp`). Not a failure. */
export class StarterAppNotNeededError extends Error {
  constructor() {
    super('The starter app was not needed any more.');
    this.name = 'StarterAppNotNeededError';
  }
}

export interface CanvasSessionAppActions {
  apps: SessionApp[];
  /** The app the App surface runs. */
  app: SessionApp | null;
  /** The apps as the Brain's build tools address them. Read through a ref by the tools. */
  buildsRef: RefObject<BoundCanvasBuild[]>;
  /** A new Builder object with a workspace behind it — durable, or in this browser. */
  createApp: (input: CreateAppInput) => Promise<BoundCanvasBuild>;
  /** Give an existing, unbound Builder object a workspace. */
  provisionApp: (nodeId: string, input: { title: string; modality: ProjectModality; containerProjectId?: number | null }) => Promise<void>;
  /** Make `nodeId` the app the surface runs. */
  selectApp: (nodeId: string) => void;
  /** The App surface shows the choice of what to make, even with apps already made (the world's "New app"). */
  startingNew: boolean;
  /** Ask for that choice. Creating an app, or choosing one, answers it. */
  startNewApp: () => void;
  /** The Brain wrote into `nodeId`: it takes the surface over from a starter. */
  appWritten: (nodeId: string) => void;
  /** Bring new or changed code cards into the app. Silent; resolves once written. */
  importCards: (app: SessionApp) => Promise<void>;
}

/**
 * The session's app, as the canvas manages it — creating one, choosing between several,
 * bringing the board's code cards into it, and making a browser-held one durable once the
 * board is claimed. The pure rules are `lib/canvasSessionApp.ts`; this hook only applies
 * them to the live board.
 */
export function useCanvasSessionApp({ nodes, nodesRef, setNodes, stage, placeAppendedRef, persistence }: {
  nodes: CreationFlowNode[];
  nodesRef: RefObject<CreationFlowNode[]>;
  setNodes: Dispatch<SetStateAction<CreationFlowNode[]>>;
  stage: CanvasProposalStage;
  placeAppendedRef: RefObject<(current: readonly CreationFlowNode[], additions: readonly CreationFlowNode[]) => CreationFlowNode[]>;
  persistence: 'local' | 'server';
}): CanvasSessionAppActions {
  const apps = useMemo(() => sessionApps(nodes), [nodes]);
  const app = primarySessionApp(apps);
  const buildsRef = useRef<BoundCanvasBuild[]>([]);
  const builds = useMemo(() => boundCanvasBuilds(apps), [apps]);
  // Mirrored after commit: only the Brain's tools read it, and they run in handlers.
  useLayoutEffect(() => { buildsRef.current = builds; }, [builds]);

  /** The data that gives a card a workspace: a durable project, or one in this browser. */
  const workspaceFor = useCallback(async (input: { title: string; modality: ProjectModality; containerProjectId?: number | null; kitId?: string; extras?: string[] }): Promise<Partial<CreationNodeData>> => {
    const kit = input.kitId ? composeKit(input.kitId, input.extras) : undefined;
    if (kit?.issues.length) throw new Error('Invalid starter kit.');
    if (persistence === 'server') {
      const ide = await createCanvasBuild(input);
      return { ...canvasBuildPatch(ide), title: input.title };
    }
    const key = newLocalAppKey();
    const modality = appModalityFor(input.modality, false);
    await seedLocalWorkspace(key, kit?.files ?? scaffoldForModality(modality) ?? scaffoldForModality(DEFAULT_MODALITY) ?? {});
    return { title: input.title, modality, [LOCAL_APP_KEY_FIELD]: key, [APP_KIT_FIELD]: input.kitId, ...(input.extras?.length ? { [APP_KIT_EXTRAS_FIELD]: input.extras } : {}), status: 'Workspace ready' };
  }, [persistence]);

  const createApp = useCallback(async (input: CreateAppInput): Promise<BoundCanvasBuild> => {
    // A requested app of the starter's platform IS the starter (`claimableStarter`): claim
    // it, so the App surface runs the app the Brain then writes, not a second one beside it.
    const starter = input.starter || input.kitId ? null : claimableStarter(sessionApps(nodesRef.current ?? []), input.modality);
    if (starter) {
      setNodes((current) => withPrimaryApp(current.map((node) => (node.id === starter.nodeId
        ? { ...node, data: { ...node.data, title: input.title, [APP_STARTER_FIELD]: undefined } }
        : node)), starter.nodeId));
      return boundCanvasBuilds([{ ...starter, title: input.title, starter: false }])[0]!;
    }
    const node = stage.createObject('build');
    const patch = await workspaceFor(input);
    // A STARTER lands only while it is still wanted: its caller has not stopped waiting
    // (`signal` — the lens's first turn ran without it), and nothing else has given the
    // board an app meanwhile (the Brain's own `canvas_create_build`). Otherwise it would be
    // a second, empty app beside the real one. A browser-held workspace is discarded; a
    // durable project already created on the server stays, unbound, like any other.
    if (input.starter && (input.signal?.aborted || sessionApps(nodesRef.current ?? []).length > 0)) {
      const localKey = canvasAppLocalKey(patch as Record<string, unknown>);
      if (localKey) void discardLocalWorkspace(localKey);
      throw new StarterAppNotNeededError();
    }
    node.data = { ...node.data, ...patch, ...(input.starter ? { [APP_STARTER_FIELD]: true } : {}) };
    const created = sessionApps([node as CreationFlowNode])[0];
    if (!created) throw new Error('The workspace was created but could not be bound to the session.');
    // The board's first app is the one the surface runs; a second takes over only from a
    // lens's starter of another platform (`newAppTakesPrimary`).
    setNodes((current) => {
      const next = [...current, ...placeAppendedRef.current(current, [node as CreationFlowNode])];
      return newAppTakesPrimary(sessionApps(current), created.modality) ? withPrimaryApp(next, node.id) : next;
    });
    return boundCanvasBuilds([created])[0]!;
  }, [nodesRef, placeAppendedRef, setNodes, stage, workspaceFor]);

  const provisionApp = useCallback(async (nodeId: string, input: { title: string; modality: ProjectModality; containerProjectId?: number | null }) => {
    const patch = await workspaceFor(input);
    setNodes((current) => withPrimaryApp(current.map((node) => (node.id === nodeId ? { ...node, data: { ...node.data, ...patch } } : node)), nodeId));
  }, [setNodes, workspaceFor]);

  const [startingNew, setStartingNew] = useState(false);
  const startNewApp = useCallback(() => setStartingNew(true), []);
  // A new app answers the ask for a new one; the surface then shows it (it takes primary, `newAppTakesPrimary`).
  const createAndShow = useCallback(async (input: CreateAppInput): Promise<BoundCanvasBuild> => {
    const build = await createApp(input);
    setStartingNew(false);
    return build;
  }, [createApp]);

  const selectApp = useCallback((nodeId: string) => {
    setStartingNew(false);
    setNodes((current) => withPrimaryApp(current, nodeId));
  }, [setNodes]);

  const appWritten = useCallback((nodeId: string) => {
    setNodes((current) => (writtenAppTakesPrimary(sessionApps(current), nodeId) ? withPrimaryApp(current, nodeId) : current));
  }, [setNodes]);

  const importingRef = useRef(false);
  const importCards = useCallback(async (target: SessionApp) => {
    if (importingRef.current) return;
    const pending = pendingCardImport(nodesRef.current ?? []);
    const paths = Object.keys(pending.files);
    if (!paths.length) return;
    importingRef.current = true;
    try {
      await Promise.all(paths.map((path) => target.store.write(path, pending.files[path])));
      notifyWorkspaceFilesChanged(target.store.id, paths);
      setNodes((current) => withImportStamps(current, pending.stamps));
    } catch (error) {
      // Unstamped cards are simply brought in on the next open; nothing is lost.
      void reportBackgroundFailure({
        title: 'CanvasAppCardImportFailed',
        message: error instanceof Error ? error.message : String(error),
        level: 'warning',
        context: { appNodeId: target.nodeId },
      });
    } finally {
      importingRef.current = false;
    }
  }, [nodesRef, setNodes]);

  // "Keep your work" made this board durable. An app still held in this browser now gets
  // a real project, its files go up, and the browser copy is dropped — once per app.
  const promotingRef = useRef(new Set<string>());
  useEffect(() => {
    if (persistence !== 'server') return;
    for (const candidate of apps) {
      if (!candidate.localKey || promotingRef.current.has(candidate.nodeId)) continue;
      const { nodeId, localKey, title, modality } = candidate;
      promotingRef.current.add(nodeId);
      void (async () => {
        const files = await readLocalWorkspace(localKey);
        const data = nodesRef.current?.find((node) => node.id === nodeId)?.data;
        const kit = data?.[APP_KIT_FIELD];
        const extras = data?.[APP_KIT_EXTRAS_FIELD];
        const ide = await createCanvasBuild({
          title,
          modality,
          kitId: typeof kit === 'string' ? kit : undefined,
          ...(Array.isArray(extras) ? { extras: extras.filter((extra): extra is string => typeof extra === 'string') } : {}),
        });
        const durable = serverFileStore(ide.storageProjectId);
        await Promise.all(Object.entries(files).map(([path, content]) => durable.write(path, content)));
        setNodes((current) => current.map((node) => (node.id === nodeId
          ? { ...node, data: { ...node.data, ...canvasBuildPatch(ide), title, [LOCAL_APP_KEY_FIELD]: undefined } }
          : node)));
        await discardLocalWorkspace(localKey);
      })().catch(() => {
        // Left local; the next mount retries. The files are still in this browser.
        promotingRef.current.delete(nodeId);
      });
    }
  }, [apps, nodesRef, persistence, setNodes]);

  return { apps, app, buildsRef, createApp: createAndShow, provisionApp, selectApp, startingNew, startNewApp, appWritten, importCards };
}

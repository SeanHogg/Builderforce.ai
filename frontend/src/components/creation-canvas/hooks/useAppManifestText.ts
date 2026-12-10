// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useEffect, useState } from 'react';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { recordedFailure } from '@/lib/reportError';
import { subscribeWorkspaceFiles } from '@/lib/workspaceFileEvents';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';

/** The first manifest path the store holds, in `MANIFEST_READ_PATHS` order, or null when it holds none. */
async function readManifestText(store: WorkspaceFileStore): Promise<string | null> {
  const paths = new Set((await store.list()).filter((entry) => entry.type === 'file').map((entry) => entry.path));
  const path = MANIFEST_READ_PATHS.find((candidate) => paths.has(candidate));
  return path ? store.read(path) : null;
}

/**
 * The session app's manifest TEXT, when the app's files live in a workspace (a starter kit's app, a Builder app)
 * rather than on the board's code cards — so the room can stand the agents it declares (`manifestAgents`).
 *
 * Read once per app, and again whenever a write to the app's workspace touches a manifest path (an agent adding a
 * team, a `/starter-kit` into the app). Null while there is no app, before the first read, or when it has no manifest.
 */
export function useAppManifestText(store: WorkspaceFileStore | null): string | null {
  // Keyed by the store it was read from, so a switch of app never shows the previous app's manifest.
  const [read, setRead] = useState<{ store: WorkspaceFileStore; text: string | null } | null>(null);
  useEffect(() => {
    if (!store) return undefined;
    let current = true;
    const load = () => {
      // A failed read leaves the room without the app's agents (as before this reader), and is reported.
      void readManifestText(store)
        .catch(recordedFailure('Reading the canvas app manifest for the room', null))
        .then((text) => { if (current) setRead({ store, text }); });
    };
    load();
    const off = subscribeWorkspaceFiles((workspaceId, paths) => {
      if (String(workspaceId) === String(store.id) && paths.some((path) => MANIFEST_READ_PATHS.includes(path))) load();
    });
    return () => {
      current = false;
      off();
    };
  }, [store]);
  return read && read.store === store ? read.text : null;
}

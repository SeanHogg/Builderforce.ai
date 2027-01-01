// No 'use client': imported only from inside the `CreationCanvas` client boundary.
import { useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { useCanvasGraph } from './canvasBoardSlices';
import { createOptionalContext } from './canvasSliceContext';

/*
 * The board's objects, held outside React: a card selects what it needs and re-renders only when that changes, where a context
 * of the whole list would re-render every card for every edit.
 */

/** The objects by id, in board order. */
export type BoardNodes = ReadonlyMap<string, CanvasObject>;

interface BoardNodesStore {
  read(): BoardNodes;
  subscribe(listener: () => void): () => void;
  publish(nodes: BoardNodes): void;
}

const byId = (nodes: readonly CanvasObject[]): BoardNodes => new Map(nodes.map((node) => [node.id, node]));

function createBoardNodesStore(initial: BoardNodes): BoardNodesStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => current,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    publish: (nodes) => {
      if (nodes === current) return;
      current = nodes;
      for (const listener of listeners) listener();
    },
  };
}

/** What a card reads where no board is above it: a preview, an embed, a test. */
const NO_BOARD = createBoardNodesStore(new Map());

const [StoreProvider, useStoreAbove] = createOptionalContext<BoardNodesStore>();

/** Publishes `nodes` to the cards under it. The store itself never changes, so a change re-renders its selectors and nothing else. */
export function BoardNodesProvider({ nodes, children }: { nodes: readonly CanvasObject[]; children: ReactNode }) {
  const lookup = useMemo(() => byId(nodes), [nodes]);
  const [store] = useState(() => createBoardNodesStore(lookup));
  useLayoutEffect(() => { store.publish(lookup); }, [lookup, store]);
  return <StoreProvider value={store}>{children}</StoreProvider>;
}

/** The open board's objects. It reads the graph itself, so an edit does not re-render the component that mounts it. */
export function CanvasBoardNodes({ children }: { children: ReactNode }) {
  return <BoardNodesProvider nodes={useCanvasGraph().nodes}>{children}</BoardNodesProvider>;
}

/**
 * What `select` reads from the board's objects, kept the same value while `equal` says nothing it reads has changed. `select` and
 * `equal` must keep their identity between renders (module functions or `useCallback`): a new one reads the board again.
 */
export function useBoardNodes<T>(select: (nodes: BoardNodes) => T, equal: (left: T, right: T) => boolean = Object.is): T {
  const store = useStoreAbove() ?? NO_BOARD;
  const read = useMemo(() => {
    let held: { nodes: BoardNodes; value: T } | null = null;
    return () => {
      const nodes = store.read();
      if (held?.nodes === nodes) return held.value;
      const next = select(nodes);
      held = { nodes, value: held && equal(held.value, next) ? held.value : next };
      return held.value;
    };
  }, [equal, select, store]);
  return useSyncExternalStore(store.subscribe, read, read);
}

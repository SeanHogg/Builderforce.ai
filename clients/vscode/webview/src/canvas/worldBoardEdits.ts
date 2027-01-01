/**
 * What a person changed on a board's objects from inside the World, until the board itself says it. An edit shows at once and is
 * saved a moment after the typing stops, one object at a time. A save that fails keeps what was typed and says so; typing again,
 * or Retry, sends it again.
 */
import type { CreationNodeData } from '@/components/creation-canvas/types';
import { recordedFailure } from '@/lib/reportError';

export type ObjectPatch = Partial<CreationNodeData>;

/** How long after the last keystroke an edit is saved. */
export const SAVE_DELAY_MS = 500;

export interface BoardEditsState {
  /** The edits still shown over the board, by object id. */
  readonly fields: Readonly<Record<string, ObjectPatch>>;
  /** The objects whose last save failed. */
  readonly failed: ReadonlySet<string>;
}

export interface BoardEdits {
  subscribe(listener: () => void): () => void;
  state(): BoardEditsState;
  edit(objectId: string, patch: ObjectPatch): void;
  retry(objectId: string): void;
  /** The board was read again: an edit that is saved is in it, so it is no longer shown over it. */
  reread(): void;
  /** Saves now what still waits. */
  flush(): Promise<void>;
}

const without = <T>(record: Readonly<Record<string, T>>, keep: (id: string) => boolean): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => keep(id)));

export function createBoardEdits(save: (objectId: string, patch: ObjectPatch) => Promise<void>, onSaved: () => void): BoardEdits {
  let state: BoardEditsState = { fields: {}, failed: new Set() };
  const listeners = new Set<() => void>();
  const unsent = new Map<string, ObjectPatch>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;

  const set = (next: Partial<BoardEditsState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const markFailed = (objectId: string, failed: boolean) => {
    if (state.failed.has(objectId) === failed) return;
    const next = new Set(state.failed);
    if (failed) next.add(objectId); else next.delete(objectId);
    set({ failed: next });
  };

  const drain = async () => {
    let saved = false;
    for (;;) {
      // One that failed waits for the person, so a board that cannot be reached is not asked over and over.
      const next = [...unsent].find(([id]) => !state.failed.has(id));
      if (!next) break;
      const [objectId, patch] = next;
      unsent.delete(objectId);
      try {
        await save(objectId, patch);
        saved = true;
      } catch (error) {
        recordedFailure('Saving an object changed in the World', undefined)(error);
        unsent.set(objectId, { ...patch, ...unsent.get(objectId) });
        markFailed(objectId, true);
      }
    }
    return saved;
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer);
    running ??= drain().then((saved) => {
      running = null;
      if (saved) onSaved();
    });
    return running;
  };

  return {
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    state: () => state,
    edit: (objectId, patch) => {
      unsent.set(objectId, { ...unsent.get(objectId), ...patch });
      set({ fields: { ...state.fields, [objectId]: { ...state.fields[objectId], ...patch } } });
      markFailed(objectId, false);
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    retry: (objectId) => { markFailed(objectId, false); void flush(); },
    reread: () => {
      if (running || !Object.keys(state.fields).some((id) => !unsent.has(id))) return;
      set({ fields: without(state.fields, (id) => unsent.has(id)) });
    },
    flush,
  };
}

/**
 * What THIS PAGE knows about the file imports behind its cards — never saved. A card's `importPending` says an
 * import was started somewhere; only this says whether one is running here, so the card can tell "being read"
 * from "was not finished" and the autosave can tell an import's result from an ordinary edit.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';

/** `reading`: this page is importing it. `elsewhere`: another tab of this browser holds it. `ended`: this page's import is over. */
export type ImportPhase = 'reading' | 'elsewhere' | 'ended';

/** A card still pending this long after its drop is not going to be finished where it was dropped. */
export const IMPORT_STALE_MS = 5 * 60_000;
/** How long a card is on screen before it may say so: the time a kept file needs to be found and resumed. */
export const IMPORT_LOOKUP_MS = 2_000;

const phases = new Map<string, ImportPhase>();
const listeners = new Set<() => void>();

export const importPhase = (cardId: string): ImportPhase | undefined => phases.get(cardId);

export function setImportPhase(cardId: string, phase: ImportPhase | undefined): void {
  if (phases.get(cardId) === phase) return;
  if (phase) phases.set(cardId, phase);
  else phases.delete(cardId);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** An import that is given up is nothing this page knows about any more: its card is free to be resumed. */
export function clearPhaseWhenGivenUp(cardId: string, givenUp: AbortSignal): void {
  const clear = (): void => setImportPhase(cardId, undefined);
  if (givenUp.aborted) clear();
  else givenUp.addEventListener('abort', clear, { once: true });
}

/** The pending cards and, for each, whether an import of this page is running or over: changes when one may need a resume. */
export function pendingImportsKey(nodes: readonly CanvasObject[]): string {
  return nodes.filter((node) => node.data.importPending === true).map((node) => {
    const phase = importPhase(node.id);
    return `${node.id}:${phase === 'reading' || phase === 'ended' ? phase : ''}`;
  }).join(' ');
}

/** {@link pendingImportsKey}, kept current as imports start, end and are given up. */
export function usePendingImports(nodes: readonly CanvasObject[]): string {
  const read = (): string => pendingImportsKey(nodes);
  return useSyncExternalStore(subscribe, read, read);
}

/** How long to keep saying "reading" for a pending card nobody on this page is importing. A card with no start time predates it: stale. */
export function importPatienceMs(startedAt: unknown, now: number): number {
  const started = typeof startedAt === 'string' ? Date.parse(startedAt) : Number.NaN;
  const left = Number.isFinite(started) ? started + IMPORT_STALE_MS - now : 0;
  // The start is another device's clock: one running ahead must not hold the message back for longer.
  return Math.min(Math.max(left, IMPORT_LOOKUP_MS), IMPORT_STALE_MS);
}

/** Whether a pending card was left unfinished. Derived for the reader; nothing is written to the board. */
export function useImportStalled(cardId: string, startedAt: unknown): boolean {
  const phase = useSyncExternalStore(subscribe, () => importPhase(cardId), () => undefined);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), importPatienceMs(startedAt, Date.now()));
    return () => clearTimeout(timer);
  }, [startedAt]);
  return phase === 'ended' || (phase === undefined && timedOut);
}

/**
 * The part of a board that must be saved at once: the cards this page has imported, and whether each is filled
 * in. It changes when a stub lands and when its file has been read, and not when anything else is edited.
 */
export function importSaveKey(nodes: readonly CanvasObject[]): string {
  if (phases.size === 0) return '';
  return nodes.filter((node) => phases.has(node.id)).map((node) => `${node.id}:${node.data.importPending === true}`).join(' ');
}

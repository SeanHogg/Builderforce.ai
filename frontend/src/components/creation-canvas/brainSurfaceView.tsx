// No 'use client' directive: imported only from `BrainDock`, `BrainSurface`, `BrainSurfaceActions`,
// `CanvasChatSurface` and `BrainObjectBody`, all inside the canvas's client boundary.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { SyncConflict } from '@builderforce/local-first';
import type { ConflictChoice } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';
import { useBoardConflicts } from '@/components/canvas/useBoardConflicts';

/** What the Brain surface's body shows: the conversation, or what it is wired to. */
export type BrainSurfaceView = 'chat' | 'context';

interface BrainSurfaceViewState {
  view: BrainSurfaceView;
  setView: (view: BrainSurfaceView) => void;
  /** The open edit conflicts of the board this surface is the conversation of (none for a placement with no board). */
  conflicts: readonly SyncConflict[];
  resolveConflict: (conflictId: string, choice: ConflictChoice) => Promise<void>;
  /** How many conflicts wait where the reader cannot see them: the card is in the Chat view, so this is the count while Context shows. */
  hiddenConflictCount: number;
}

const BrainSurfaceViewContext = createContext<BrainSurfaceViewState | null>(null);

/**
 * WHICH VIEW ONE BRAIN SURFACE IS SHOWING, shared by its header and its body.
 *
 * The Context toggle used to live in a row of its own under the header — a "CHAT" caption and one
 * icon — because the body owned the view and the header could not reach it. That second row is gone:
 * the toggle sits in the one header row with the other controls, and both read this. Each placement
 * (edge dock, Brain Object, chat surface) wraps its header and body in one provider, so two
 * placements never share a view.
 *
 * It is also the ONE reader of the board's open edit conflicts for its placement (`boardId`, absent
 * for a placement that shows no conflicts): the card in the conversation and the count on the toggle
 * that leads back to it are fed by this single store subscription.
 */
export function BrainSurfaceViewProvider({ boardId, children }: { boardId?: string | undefined; children: ReactNode }) {
  const [view, setView] = useState<BrainSurfaceView>('chat');
  const { conflicts, resolve } = useBoardConflicts(boardId ?? '', boardId !== undefined);
  const value = useMemo<BrainSurfaceViewState>(() => ({
    view, setView, conflicts, resolveConflict: resolve, hiddenConflictCount: view === 'chat' ? 0 : conflicts.length,
  }), [view, conflicts, resolve]);
  return <BrainSurfaceViewContext.Provider value={value}>{children}</BrainSurfaceViewContext.Provider>;
}

export function useBrainSurfaceView(): BrainSurfaceViewState {
  const state = useContext(BrainSurfaceViewContext);
  if (!state) throw new Error('useBrainSurfaceView must be used inside a BrainSurfaceViewProvider');
  return state;
}

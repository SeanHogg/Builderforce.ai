/**
 * The Brain surface's own state: whether the dock is open, what arrived while it was shut,
 * and the run and preference fields the conversation's placements are built from
 * (`useCanvasConversationProps`).
 *
 * The Brain Object's body reads it from context — never CreationNode itself — to draw
 * Brain's mark or its closed preview. The transcript is not in here: the conversation is
 * drawn by the dock and the Chat lens, never inside a card.
 */

import { createContext, useContext } from 'react';
import type { PendingTurn, RunServedBy } from '@seanhogg/builderforce-brain-embedded';
import type { BrainSurfaceBodyProps } from './BrainSurface';

export interface BrainSurfaceCollaborator {
  userId: string;
  displayName: string | null;
  typing?: boolean;
  /** They started a Brain turn that has not settled — see `peerBrainRuns`. */
  askingBrain?: boolean;
}

export interface BrainSurfaceContextValue {
  /** False when the user closed Brain — the Object shows its anchor. */
  open: boolean;
  /**
   * Assistant replies that landed while this surface was NOT on screen. Zero while it
   * is open, because you are reading it.
   *
   * Published here as well as on the header's Brain button so the closed Brain Object can say
   * the same thing without counting again: two answers to "did anything arrive" would drift
   * the first time either changed. Computed once by `useBrainUnreadReplies`.
   */
  unreadReplies: number;
  /** Whether anything may offer to reveal Brain. Presenting no longer hides it (`brainChatShown`), so the canvas always passes true. */
  canOpen: boolean;
  /** The person's ONE "Show execution steps" choice (`useExecutionStepsPreference`) - default ON. */
  showExecutionSteps: boolean;
  /** The run store's view of the run's serving route — the live model indicator. */
  runServedBy: RunServedBy | null;
  /** The optimistic bubble the run carries until its transcript row lands. */
  pendingRunTurn: PendingTurn | null;
  /** The session's run key (`canvasRunKey`) — Stop and tool approvals answer it. */
  runKey: string;
  /** The board this conversation belongs to — whose conflicts the conversation shows as a card. */
  boardId?: string;
  /** Rate a Brain reply on this board. Undefined on a board with nothing to file a
   *  rating against (a guest session, or a turn with no resolved model), which hides
   *  the thumbs rather than offering a control that would silently do nothing. */
  onRateMessage?: BrainSurfaceBodyProps['onRateMessage'];
  /** This viewer's thumb per message id, so a press stays lit. */
  ratings?: BrainSurfaceBodyProps['ratings'];
  /** The last turn's no-model refusal (`brainTurn/modelRefusal.ts`) as THE banner with its
   *  remedies, so the closed Brain Object offers them as the conversation does. */
  refusal?: BrainSurfaceBodyProps['refusal'];
  /** THE canvas prompt's id - where the transcript's translator hint opens the model menu. */
  composerId?: string;
  /** The canvas's `/` commands, so the dock and the chat lens draw the same command rows. */
  composerCommands?: BrainSurfaceBodyProps['composerCommands'];
  /** Select the Brain Object and open the dock. */
  onOpen: (nodeId: string) => void;
  onShowExecutionStepsChange: (show: boolean) => void;
}

const BrainSurfaceContext = createContext<BrainSurfaceContextValue | null>(null);

export const BrainSurfaceProvider = BrainSurfaceContext.Provider;

/**
 * Null outside a canvas (an isolated node render, a test, an export). The Brain
 * Object falls back to its anchor preview there, which reads from node data alone.
 */
export function useBrainSurface(): BrainSurfaceContextValue | null {
  return useContext(BrainSurfaceContext);
}

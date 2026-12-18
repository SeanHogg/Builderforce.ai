/**
 * The channel that lets the Brain Object on the graph BE the conversation.
 *
 * When the Brain surface is inline, the transcript renders inside the Brain Object
 * node instead of in an edge panel. A React Flow node cannot simply take that state
 * as a prop: `nodeTypes` has to keep a stable identity or React Flow remounts every
 * node on the board, so anything that changes per token (messages, trace, running)
 * has to reach the node some other way. Context is that way.
 *
 * It is consumed by the Brain Object's body ALONE — never by CreationNode itself —
 * so a streaming reply re-renders one node, not the whole board.
 */

import { createContext, useContext } from 'react';
import type { Edge } from '@xyflow/react';
import type { BrainMessage, BrainTraceEvent, PendingTurn, RunServedBy } from '@seanhogg/builderforce-brain-embedded';
import type { GuestSignupPrompt } from '@/components/GuestSignupCta';
import type { CreationFlowNode } from './CreationNode';
import type { BrainDockMode } from './brainDockPreferences';
import type { BrainSurfaceBodyProps } from './BrainSurface';

export interface BrainSurfaceCollaborator {
  userId: string;
  displayName: string | null;
  typing?: boolean;
  /** They started a Brain turn that has not settled — see `peerBrainRuns`. */
  askingBrain?: boolean;
}

export interface BrainSurfaceContextValue {
  /** False in present mode or when the user closed Brain — the Object shows its anchor. */
  open: boolean;
  /**
   * Assistant replies that landed while this surface was NOT on screen. Zero while it
   * is open, because you are reading it.
   *
   * Published here as well as on the launcher pill so the inline Brain Object can say
   * the same thing without counting again: a board whose Brain is a card rather than a
   * dock has the same "did anything arrive" question, and two answers to it would drift
   * the first time either changed. Computed once by `useBrainUnreadReplies`.
   */
  unreadReplies: number;
  /** Whether anything may offer to reveal Brain. Presenting no longer hides it (`brainChatShown`), so the canvas always passes true. */
  canOpen: boolean;
  mode: BrainDockMode;
  /** The person's ONE "Show execution steps" choice (`useExecutionStepsPreference`) - default ON. */
  showExecutionSteps: boolean;
  running: boolean;
  /** Epoch ms the in-flight turn began, so every surface narrates the same phase. */
  runStartedAt: number | null;
  /** The run store's view of the run's serving route — the live model indicator. */
  runServedBy: RunServedBy | null;
  /** The optimistic bubble the run carries until its transcript row lands. */
  pendingRunTurn: PendingTurn | null;
  /** The session's run key (`canvasRunKey`) — Stop and tool approvals answer it. */
  runKey: string;
  /** The board this conversation belongs to — whose conflicts the conversation shows as a card. */
  boardId?: string;
  messages: BrainMessage[];
  trace: BrainTraceEvent[];
  nodes: CreationFlowNode[];
  edges: Edge[];
  collaborators: BrainSurfaceCollaborator[];
  joinedCollaborator: BrainSurfaceCollaborator | null;
  /** Re-send a transcript message as the next canvas turn ("send again"). */
  onReplayMessage: (message: BrainMessage, role: 'user' | 'assistant') => void;
  /** Answer an ask_user card — the choice becomes the next canvas turn. */
  onAnswerQuestion: (answer: string) => void;
  /** Rate a Brain reply on this board. Undefined on a board with nothing to file a
   *  rating against (a guest session, or a turn with no resolved model), which hides
   *  the thumbs rather than offering a control that would silently do nothing. */
  onRateMessage?: (message: BrainMessage, rating: 1 | -1 | 0) => void;
  /** This viewer's thumb per message id, so a press stays lit. */
  ratings?: Record<number, 1 | -1>;
  /** The guest wall this conversation ran into, so BOTH placements offer the same
   *  way forward. Null on every signed-in board. */
  guestSignup: GuestSignupPrompt | null;
  /** The last turn's no-model refusal (`brainTurn/modelRefusal.ts`) as THE banner with its
   *  remedies, so every placement — the inline Brain Object included — offers them. */
  refusal?: BrainSurfaceBodyProps['refusal'];
  /** THE canvas prompt's id - where the transcript's translator hint opens the model menu. */
  composerId?: string;
  /** The canvas's `/` commands, so the inline Brain Object draws the same command rows as the dock and the chat lens. */
  composerCommands?: BrainSurfaceBodyProps['composerCommands'];
  /** Select the Brain Object and reveal the conversation, wherever it lives. */
  onOpen: (nodeId: string) => void;
  onModeChange: (mode: BrainDockMode) => void;
  onShowExecutionStepsChange: (show: boolean) => void;
  onClose: () => void;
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

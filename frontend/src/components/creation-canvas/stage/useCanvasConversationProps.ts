import { useMemo } from 'react';
import type { Edge } from '@xyflow/react';
import type { BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import type { BrainSurfaceBodyProps } from '../BrainSurface';
import type { CreationFlowNode } from '../CreationNode';
import type { useCanvasBrainSurface } from '../hooks/useCanvasBrainSurface';

type BrainSurface = ReturnType<typeof useCanvasBrainSurface>;

/** The live conversation as BOTH of its full-size placements take it. */
export type CanvasConversationProps = BrainSurfaceBodyProps & { onShowExecutionStepsChange: (show: boolean) => void };

export interface CanvasConversationInput {
  brain: Pick<BrainSurface, 'brainMessages' | 'brainReveal' | 'brainRunning' | 'brainRunShownStartedAt' | 'brainNode' | 'brainCollaborators' | 'replayBrainMessage' | 'answerBrainQuestion' | 'brainSurface' | 'guestSignupPrompt'>;
  trace: BrainTraceEvent[];
  nodes: CreationFlowNode[];
  edges: Edge[];
  joinedCollaborator: BrainSurfaceBodyProps['joinedCollaborator'];
  /** The last turn's no-model refusal, as THE banner beside the conversation. */
  refusal: BrainSurfaceBodyProps['refusal'];
}

/**
 * ONE conversation, two placements. The chat SURFACE and the edge DOCK used to be handed
 * the same sixteen props spelled out twice, which is two lists to keep in step every time
 * the transcript learns something new. They are one memoized bundle now, spread into
 * both, so they cannot drift into two subtly different chats.
 */
export function useCanvasConversationProps({ brain, trace, nodes, edges, joinedCollaborator, refusal }: CanvasConversationInput): CanvasConversationProps {
  const { brainMessages, brainReveal, brainRunning, brainRunShownStartedAt, brainNode, brainCollaborators, replayBrainMessage, answerBrainQuestion, brainSurface, guestSignupPrompt } = brain;
  return useMemo(() => ({
    // The person's ONE "Show execution steps" choice, read off the surface the way every placement reads it.
    showExecutionSteps: brainSurface.showExecutionSteps,
    onShowExecutionStepsChange: brainSurface.onShowExecutionStepsChange,
    messages: brainMessages,
    revealMessage: brainReveal,
    trace,
    running: brainRunning,
    runStartedAt: brainRunShownStartedAt,
    // The optimistic bubble and the live model, off the run store's snapshot — the
    // same two fields the inline Brain Object reads off the surface context.
    pendingTurn: brainSurface.pendingRunTurn,
    servedBy: brainSurface.runServedBy ?? undefined,
    runKey: brainSurface.runKey,
    ...(brainSurface.boardId ? { boardId: brainSurface.boardId } : {}),
    node: brainNode,
    nodes,
    edges,
    collaborators: brainCollaborators,
    joinedCollaborator,
    onReplayMessage: replayBrainMessage,
    onAnswerQuestion: answerBrainQuestion,
    onRateMessage: brainSurface.onRateMessage,
    ratings: brainSurface.ratings,
    guestSignup: guestSignupPrompt,
    refusal,
    composerId: brainSurface.composerId,
    ...(brainSurface.composerCommands ? { composerCommands: brainSurface.composerCommands } : {}),
  }), [refusal, brainSurface.composerId, brainSurface.composerCommands, brainSurface.showExecutionSteps, brainSurface.onShowExecutionStepsChange, brainCollaborators, brainMessages, brainNode, brainReveal, brainRunShownStartedAt, brainRunning, brainSurface.onRateMessage, brainSurface.pendingRunTurn, brainSurface.ratings, brainSurface.runKey, brainSurface.boardId, brainSurface.runServedBy, edges, guestSignupPrompt, joinedCollaborator, nodes, replayBrainMessage, answerBrainQuestion, trace]);
}

/**
 * The run request a conversation hands the run store for one turn: its render-time options, the transcript behind the
 * turn (the seed, the persisted ids a fold covers, what the earlier turns read) and the turn itself. Pure, so
 * `useBrainConversation` keeps only the wiring; every surface builds its turn's request here.
 */

import { scopeToConsolidation } from '@seanhogg/builderforce-memory/working';
import type { BrainMessage } from './types';
import type { ContentPart } from './streamChatCompletion';
import type { BrainRunRequest } from './brainRunStore';
import { transcriptSeedOf } from './transcriptSeed';
import { injectedTurnIdsOf } from './injectedTurn';
import { priorResearchDigest } from './priorResearch';
import type { BrainRuntime } from './config';
import type { UseBrainConversationOptions } from './conversationTypes';

/** What a request takes from the conversation's options and the provider's runtime (captured at run start). */
export interface ConversationRequestBase extends Pick<UseBrainConversationOptions,
  | 'entryPoint' | 'opening' | 'model' | 'modelStrict' | 'routingMode' | 'pickFallbackModel' | 'windowSources' | 'onDeviceTasks'
  | 'maxTokens' | 'reasoning' | 'runTool' | 'needsConfirm' | 'answerQuestion' | 'evermind' | 'augmentSystemPrompt'
  | 'projectId' | 'chatMode' | 'chatRoster'> {
  /** The system prompt with the surface's extra context appended. */
  fullSystemPrompt: string;
  toolSpecs: UseBrainConversationOptions['toolSpecs'];
  stream: BrainRuntime['stream'];
  persistence: BrainRuntime['persistence'];
  onActivity: BrainRunRequest['onActivity'];
}

export function buildConversationRequest(
  base: ConversationRequestBase,
  history: BrainMessage[],
  researchFrom: BrainMessage[],
  userTurn: string | ContentPart[],
  userTurnMessageId?: number,
  turnInjected = false,
): BrainRunRequest {
  // The seed and the persisted ids behind it (a fold records what its note covers),
  // and what the earlier turns READ (`priorResearch.ts`).
  const seed = transcriptSeedOf(history);
  // The rows the person did not write (a Resume continuation, `injectedTurn.ts`): never person turns in the run.
  const injectedTurnIds = [...injectedTurnIdsOf(history), ...(turnInjected && userTurnMessageId != null ? [userTurnMessageId] : [])];
  return {
    entryPoint: base.entryPoint,
    resolvedSystemPrompt: base.fullSystemPrompt,
    ...(base.opening ? { opening: base.opening } : {}),
    tools: base.toolSpecs && base.toolSpecs.length > 0 ? base.toolSpecs : undefined,
    model: base.model,
    modelStrict: base.modelStrict,
    routingMode: base.routingMode,
    pickFallbackModel: base.pickFallbackModel,
    ...(base.windowSources ? { windowSources: base.windowSources } : {}),
    ...(base.onDeviceTasks ? { onDeviceTasks: base.onDeviceTasks } : {}),
    maxTokens: base.maxTokens,
    reasoning: base.reasoning,
    runTool: base.runTool,
    needsConfirm: base.needsConfirm,
    answerQuestion: base.answerQuestion,
    stream: base.stream,
    persistence: base.persistence,
    onActivity: base.onActivity,
    evermind: base.evermind,
    augmentSystemPrompt: base.augmentSystemPrompt,
    seed: seed.messages,
    seedIds: seed.ids,
    ...(injectedTurnIds.length > 0 ? { injectedTurnIds } : {}),
    priorResearch: priorResearchDigest(scopeToConsolidation(researchFrom)),
    userTurn,
    ...(userTurnMessageId != null ? { userTurnMessageId } : {}),
    projectId: base.projectId,
    chatMode: base.chatMode,
    chatRoster: base.chatRoster,
  };
}

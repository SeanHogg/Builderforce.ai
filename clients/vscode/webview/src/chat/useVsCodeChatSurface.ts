/**
 * WHAT THE EDITOR'S CHAT SURFACE HOLDS: the open chat, its run and everything bound to it, each part in its own hook. `VsCodeChatSurface` draws it.
 */
import { useCallback, useId, useMemo, useState } from 'react';
import { useBrainConversation, useBrainConfig, useComposerDraftStore, effortProfile, reasoningForRun, lastServedModel, serverChatIdOf, type ChatRosterAgent } from '@seanhogg/builderforce-brain-embedded';
import { useUserPromptHistory } from '@seanhogg/builderforce-brain-ui';
import { usePendingQuestion } from './usePendingQuestion';
import { usePrefetchChips } from './usePrefetchChips';
import { authedFetch } from '../bridge/authedFetch';
import { getToken, refreshToken, type InitData } from '../bridge/vscodeBridge';
import { makeT, ratingFailureLabelOf, timelineLabels, toolConfirmLabels } from './chatLabels';
import { useChatAudience } from './useChatAudience';
import { useChatMemory } from './useChatMemory';
import { useChatSend } from './useChatSend';
import { useChatInterruptedResume } from './useChatInterruptedResume';
import { useAssociatedProject } from './useAssociatedProject';
import { useChatOpening } from './useChatOpening';
import type { PageCommandPort } from './pageCommandPort';
import { useComposerActions } from './useComposerActions';
import { useComposerControls } from './useComposerControls';
import { useCopyDiagnostics } from './useCopyDiagnostics';
import { useHostRunBinding } from './useHostRunBinding';
import { useRunShaping } from './useRunShaping';
import { useChatVisibility, useSessionActions } from './useSessionActions';
import { useTicketRail } from './useTicketRail';
import { useChatHistoryView } from './useChatHistoryView';
import { useVsCodeChats } from './useVsCodeChats';

/** The chat list's id, for the header's History lever. */
export const HISTORY_ID = 'bf-chat-history';

export function useVsCodeChatSurface({ init, pageCommands }: { init: InitData; pageCommands: PageCommandPort }) {
  const t = useMemo(() => makeT(init.labels), [init.labels]);
  // The composer, as the error banner names it to open ITS `/` menu ("Pick a model").
  const composerId = useId();
  const { persistence } = useBrainConfig();
  // The conversation list — the shared `useBrainChats` plus the editor's own bindings.
  const vsChats = useVsCodeChats(init, t('app.newChat', 'New chat'));
  const {
    chatId, setChatId, chats, activeChat, reloadChats, onFirstUserTurn, ensureChatId, drafts,
    runStatus, titleOf, chatMode, selectMode, setMemoryEnabled: persistMemory, armMemory,
  } = vsChats;
  // The header's History lever swaps the body to the chat list; opening a chat closes it.
  const { historyOpen, toggleHistory, openChat, rows, query, setQuery, showArchived, toggleArchived, filteredChats, total } = useChatHistoryView(vsChats);

  // The composer's text: an external store, so a keystroke re-renders the textarea and not this surface.
  const draftStore = useComposerDraftStore();
  const [focusToken, setFocusToken] = useState(0);
  // Stable reference so a keystroke does not hand <BrainTimeline> a fresh `labels` object
  // and defeat its React.memo (every message's markdown re-parsing per character).
  const tlLabels = useMemo(() => timelineLabels(init.labels), [init.labels]);
  const confirmLabels = useMemo(() => toolConfirmLabels(init.labels), [init.labels]);
  // The PreFetch chips (confirm chip + next-step chips; the HOST runs their commands).
  const prefetchChips = usePrefetchChips(init.labels);
  // Composer run-shaping toggles (Effort / Thinking / Browse the web) — REAL request params.
  const shaping = useRunShaping();
  const { effort, thinking, webBrowsing } = shaping;
  // The webview reaches /api/brain directly (CORS allows the webview origin).
  // A 401 re-mints (one shared exchange per burst) and retries the read once.
  const apiReq = useMemo(() => authedFetch(init.baseUrl, getToken, refreshToken), [init.baseUrl]);

  const { chatVisibility, setChatVisibility, chatIsOwner } = useChatVisibility(chatId, persistence);
  const { associatedProjectId, associatedProject } = useAssociatedProject(init, activeChat);
  const { opening, setTurnLimbic, persona, setPersona, personaAgents, personaModelId } = useChatOpening({
    init, apiReq, associatedProject, effort, webBrowsing,
  });

  // `maxTokens` is a universal param so the client owns it; `reasoning` is vendor-NEUTRAL
  // intent the gateway maps against the model it actually resolves.
  const effortMaxTokens = effortProfile(effort).maxTokens;
  const reasoning = useMemo(() => reasoningForRun({ effort, thinking }), [effort, thinking]);

  // The auto-approve gate, the models this tenant may run, and the run context the host reads (`useHostRunBinding`).
  const { autoApprove, setAutoApproveMode, autoAnswerQuestion, models } = useHostRunBinding({ init, apiReq, chatId, persona, personaModelId });
  const { modelSurface, composerModels } = models;

  const { memoryEnabled, setMemoryEnabled, evermind } = useChatMemory({
    init, chatId, activeChat, projectId: associatedProjectId, persistence, reloadChats, persistMemory, armMemory,
  });

  // The roster the RUN is told about, mirrored into state (see `useChatAudience`).
  const [chatRoster, setChatRoster] = useState<ChatRosterAgent[]>([]);

  const ratingFailureLabel = useMemo(() => ratingFailureLabelOf(init.labels), [init.labels]);
  const conv = useBrainConversation({
    entryPoint: 'vscode',
    chatId,
    modality: 'ide',
    // The chat's project powers the run loop's "a code change is always tied to a ticket"
    // backstop (a from_delta ticket for this project, linked to the chat).
    projectId: associatedProjectId,
    // The RAW pick: the host decides whether the persona's model applies (`personaModel` rides the host run context above).
    model: init.model,
    modelStrict: init.modelStrict,
    // Absent = Auto: the gateway applies the account's `cloudOrder` (host `modelState`).
    routingMode: init.routingMode,
    maxTokens: effortMaxTokens,
    reasoning,
    // DATA for the run's opening prompt — the host run builds the prompt from it (`BrainRunRequest.opening`).
    opening,
    ensureChatId,
    drafts,
    onActivity: reloadChats,
    onFirstUserTurn,
    evermind,
    // The conversation's own mode decides which directive rides the turn (`chatModeDirective`).
    chatMode,
    // WHO IS IN THIS CHAT: invited agents become the default owners of work-mode work and
    // are named in the prompt — without it the IDE session made every change itself.
    chatRoster,
    // Auto-mode (the same ref the gate's needsConfirm reads) also answers an ask_user
    // question automatically instead of stalling the run for a human click. Named
    // apart from the composer send's `answerQuestion` (useChatSend) it shadows.
    answerQuestion: autoAnswerQuestion,
    // A thumb that could not be saved is told in the editor's language (host bundle `app.ratingSaveFailed`).
    ratingFailureLabel,
  });

  // The chat OFF this machine (PRD 36): every server-addressed call — the rail, who is
  // invited, the diagnostics — names its bound server id, or is not made.
  const serverChatId = serverChatIdOf(activeChat);
  const rail = useTicketRail({ init, apiReq, serverChatId, chatClientId: activeChat?.clientId ?? null, chats, persistence, reloadChats, reloadMessages: conv.reloadMessages });
  const { ticketAdapter, ticketRefresh, inviteAgent, linkTicket } = rail;
  // Multi-party chat: who a message goes to (the BRAIN executes; an invited agent/human is
  // talked to), and the live sub-agents a message can steer.
  const audience = useChatAudience({ ticketAdapter, chatId, serverChatId, messages: conv.messages, ticketRefresh, draftStore, personaAgents, onRoster: setChatRoster });
  const { participants, liveChildren, mentionable, recipient, chooseRecipient } = audience;

  // A run's steps are persisted as durable step rows by the run loop the HOST drives
  // (`brainRunHost.ts`), not here: runs outlive this view.
  const { queued, submit, queueAfter, stop, answerQuestion, continueChat, replayMessage, sendSteers } = useChatSend({
    conv, chatId, drafts, draftStore, recipient, chooseRecipient, liveChildren, setTurnLimbic, reloadChats,
  });
  // An interrupted run's Resume: open its chat, send the continuation through THIS door, ack the run once the host claims it.
  // An open-only Resume (under 100%, no journaled run) scopes its turn to the chat's linked tickets.
  const ticketStatsOf = useCallback((id: number) => {
    const c = chats.find((c) => c.id === id);
    return c ? { doneCount: c.ticketDoneCount ?? 0, openCount: c.ticketOpenCount ?? 0, progressPct: c.ticketProgressPct } : undefined;
  }, [chats]);
  const interruptedResume = useChatInterruptedResume({ t, chatId, openChat, continueChat, runStatus, ticketStatsOf });

  // The question this chat is BLOCKED on (banner + its "show me" reveal into the transcript).
  const { pendingQuestion, askLabels, reveal, revealQuestion } = usePendingQuestion(conv.messages, init.labels);
  // What actually answered, not what was requested (under auto `init.model` is the plan default).
  const servedModel = useMemo(() => lastServedModel(conv.messages), [conv.messages]);
  // Up / Down in the prompt recall what the person sent in this chat (stable while the texts are unchanged).
  const promptHistory = useUserPromptHistory(conv.messages);

  const { canCopy, copyTranscript } = useCopyDiagnostics({
    init, conv, chatId, activeChat, chatVisibility, chatMode, associatedProject, associatedProjectId,
    modelSurface, ticketAdapter, apiReq, t,
  });
  const session = useSessionActions({
    chatId, conv, persistence, activeChat, fallbackProjectId: init.project?.id ?? null, setChatId, reloadChats, t,
  });

  // A starter seeds the box (the person edits and sends it) and hands it focus.
  const pickStarter = useCallback((prompt: string) => { draftStore.set(prompt); setFocusToken((n) => n + 1); }, [draftStore]);
  // `/` commands, "Send again", host seeds and the queue door - all through the composer's one submit.
  const { commands: composerCommands, sessionAgents, replayAny, queueOrCommand, agentNotice, dismissAgentNotice } = useComposerActions({
    init, draftStore, persistence, t, openChat, reloadChats, inviteAgent, linkTicket, submit, queueAfter, replayMessage, seed: pickStarter,
    ensureChatId, reloadMessages: conv.reloadMessages, messages: conv.messages, activeChatId: chatId, pageCommands,
  });

  const { modeControl, memoryControl, autoModeControl, onNewChat, menuActions, historyControl } = useComposerControls({
    chatMode, selectMode, memoryEnabled, setMemoryEnabled, autoApprove, setAutoApproveMode,
    historyOpen, toggleHistory, historyId: HISTORY_ID, openChat, canCopy, copyTranscript, t,
  });

  return {
    t, composerId, vsChats, draftStore, tlLabels, confirmLabels, prefetchChips, shaping, apiReq, conv, serverChatId, rail, audience,
    interruptedResume, servedModel, promptHistory, session, pickStarter, persistence, chatId, chats, activeChat, ensureChatId, runStatus,
    titleOf, historyOpen, openChat, rows, query, setQuery, showArchived, toggleArchived, filteredChats, total, chatVisibility,
    setChatVisibility, chatIsOwner, associatedProjectId, persona, setPersona, personaAgents, setAutoApproveMode, models, composerModels,
    ticketAdapter, linkTicket, participants, liveChildren, mentionable, recipient, chooseRecipient, queued, stop, answerQuestion,
    sendSteers, pendingQuestion, askLabels, reveal, revealQuestion, composerCommands, sessionAgents, replayAny, queueOrCommand,
    agentNotice, dismissAgentNotice, modeControl, memoryControl, autoModeControl, onNewChat, menuActions, historyControl, focusToken,
  };
}

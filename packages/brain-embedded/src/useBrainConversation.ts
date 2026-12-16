'use client';

/**
 * The Brain's React binding: messages + send + the live view of the agent loop.
 *
 * The tool-call agent loop itself lives in {@link ./brainRunStore} (a
 * module-level singleton keyed by RunKey), NOT in this hook — so a run survives
 * the unmount of the component that started it. When the Brain navigates the
 * user mid-run, the route-scoped panel unmounts and a different one mounts; both
 * subscribe to the same run cell, so the loop keeps streaming into whichever
 * Brain is on screen and a second instance can never spawn a duplicate loop.
 *
 * The key is a chat's id, or a string key for a conversation that is not a chat row (the Canvas's
 * `canvas:<sessionId>`): every surface reads its conversation through this ONE hook.
 *
 * This hook: loads/persists the visible message list, mirrors the run snapshot
 * (running / streaming delta / error / pending confirmation) into render state,
 * and seeds + starts a run on send / auto-reply. The pieces it is built from live beside it:
 * `useChatTranscript`, `usePendingTurns`, `useConversationRatings`, `buildConversationRequest`,
 * `requestAddressedReplies`, `useAutoReplyTrailingTurn`, `launchCancel`.
 *
 * Persistence note: the user message and EVERY assistant turn that produced
 * visible text are persisted — both a tool-call turn's narration and the final
 * answer — so each shows as its own durable bubble instead of being erased when
 * the next turn reuses the streaming buffer. Only the tool plumbing (the
 * `tool_calls` metadata and tool results) stays in-memory in the run store (the
 * chat tables have no tool columns); pure tool-call turns with no text persist
 * nothing.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import { useOptionalBrainConfig } from './config';
import { HOST_TRANSCRIPT_RUNTIME } from './hostTranscriptRuntime';
import { useRunSnapshot } from './useRunSnapshot';
import { type BrainMessage, type ChatInputAttachment } from './types';
import { isInjectedTurnMetadata, withInjectedMeta } from './injectedTurn';
import { useChatTranscript } from './useChatTranscript';
import { usePendingTurns } from './usePendingTurns';
import { useAutoReplyTrailingTurn } from './useAutoReplyTrailingTurn';
import { startsRun, unansweredTurnIndex } from './userTurnRuns';
import { useComposerAttachments } from './useComposerAttachments';
import { useContinuation } from './useContinuation';
import { composeUserTurn, userTurnContentOf } from './attachmentTranscript';
import { contextUsageOf } from './contextUsage';
import { withDirectedMetadata, isDirectedToParticipant, directedRecipientList, type DirectedRecipient, type DirectedGroup } from './directedMessage';
import { buildBrainTriageReport } from './brainTriage';
import type { DraftToken } from './draftBinding';
import { useLaunchCancel, type DraftSend } from './launchCancel';
import { getRunWorkflow } from './runStore/runControl';
import { buildConversationRequest, type ConversationRequestBase } from './buildConversationRequest';
import { requestAddressedReplies } from './requestAddressedReplies';
import { useConversationRatings } from './useConversationRatings';
import { useRatingNotice } from './useRatingNotice';
import type { UseBrainConversation, UseBrainConversationOptions } from './conversationTypes';
import {
  startRun,
  stopBeforeStart,
  isLive,
  getRunTrace,
  resolveRunConfirm,
  clearRunError,
  type BrainRunRequest,
  type RunKey,
} from './brainRunStore';

export type { UseBrainConversation, UseBrainConversationOptions } from './conversationTypes';
export { unansweredTurnIndex } from './userTurnRuns';

export function useBrainConversation(options: UseBrainConversationOptions): UseBrainConversation {
  // A host that stores its own transcript needs no provider (the Canvas mounts bare in tests); every other conversation requires one.
  const runtime = useOptionalBrainConfig();
  if (!runtime && !options.hostTranscript) throw new Error('useBrainConfig must be used within a BrainProvider');
  const { persistence, resolveSystemPrompt, stream, imagePrep } = runtime ?? HOST_TRANSCRIPT_RUNTIME;
  const {
    entryPoint, chatId, hostTranscript, hostRatingPersistence, modality = 'designer', projectId, extraSystem, opening, systemPrompt, model, modelStrict, routingMode,
    pickFallbackModel, windowSources, onDeviceTasks, maxTokens, reasoning, toolSpecs, runTool, needsConfirm, answerQuestion,
    ensureChatId, drafts, onActivity, onFirstUserTurn, evermind, augmentSystemPrompt, chatMode, chatRoster, prepareRun, ratingFailureLabel,
  } = options;

  // Which chats THIS hook instance has a send in flight for: persisting the user turn,
  // then holding until the run settles (a driver-owned run's `running` only lands with
  // its first sync, so the snapshot alone would leave a gap). Keyed by chat because one
  // instance serves a panel that WALKS between chats — a single boolean made a send in
  // chat A mark every chat busy, so "New chat" showed A's Stop button, queued its
  // composer behind A, and could not run in parallel. `null` is a draft chat whose
  // server row `ensureChatId` is still creating.
  const sendingRef = useRef<ReadonlySet<RunKey | null>>(new Set());
  const [sendingChats, setSendingChats] = useState<ReadonlySet<RunKey | null>>(sendingRef.current);
  const { cancelledLaunchRef, launchingRef, beginDraftSend, endDraftSend, stopConversation } = useLaunchCancel(sendingRef);
  const markSending = useCallback((key: RunKey | null, on: boolean) => {
    const next = new Set(sendingRef.current);
    if (on) next.add(key);
    else next.delete(key);
    sendingRef.current = next;
    setSendingChats(next);
  }, []);
  const localSending = sendingChats.has(chatId);
  // The chat on screen NOW. A send outlives a switch, and must not write its turn (or
  // its failure) into the conversation the user moved to.
  const chatIdRef = useRef(chatId);
  chatIdRef.current = chatId;
  const [localError, setLocalError] = useState('');
  // An attachment's failure is shown on its own chip (`attachmentChips`), not as the chat's error.
  const composer = useComposerAttachments(persistence, imagePrep);
  const { pending: pendingAttachments, chips: attachmentChips, uploading } = composer;
  const autoRepliedChatIdRef = useRef<RunKey | null>(null);

  // Live view of the chat's run (owned by the module-level store) — always THIS chat's
  // cell, including on the render a switch lands in.
  const snapshot = useRunSnapshot(chatId);

  // The durable transcript for the chat on screen (`useChatTranscript`) - or, for a host that stores its own, the rows it hands
  // over: nothing is loaded, spliced or auto-answered then.
  const loaded = useChatTranscript(persistence, hostTranscript ? null : chatId, snapshot, {
    onLoadStart: () => setLocalError(''),
    onLoadError: setLocalError,
  });
  const { updateMessages, reloadMessages } = loaded;
  const messages = (hostTranscript as BrainMessage[] | undefined) ?? loaded.messages;
  const loadingMessages = hostTranscript ? false : loaded.loadingMessages;
  // The just-sent turn, drawn before its row is saved (`usePendingTurns`). That hook also owns the
  // pre-send `announceTurn` seam and surfaces `servedBy` - the "what is answering me" state lives
  // next to the turn it answers, not scattered through this hook.
  const pending = usePendingTurns(chatId, messages, {
    currentChat: () => chatIdRef.current,
    servedBy: snapshot.servedBy,
  });
  const { open: openPending, close: closePending, rekey: rekeyPending, announceTurn } = pending;
  // A failed thumb goes to its own non-blocking notice, never `setLocalError` (that would override an open run banner and its remedy).
  const { ratingNotice, reportRatingFailure, clearRatingNotice } = useRatingNotice(chatId, chatIdRef);
  const { ratings, rateMessage } = useConversationRatings(hostRatingPersistence ?? persistence, chatId, messages, reportRatingFailure, ratingFailureLabel);

  const resolvedSystemPrompt = systemPrompt ?? resolveSystemPrompt(modality);
  const fullSystemPrompt = extraSystem ? `${resolvedSystemPrompt}\n${extraSystem}` : resolvedSystemPrompt;

  /** The options a turn's request is built from (captured at run start). */
  // The run reports activity against a chat row; a session key (the Canvas) has none, so the run is never handed the callback
  // (it would be called with the placeholder chat id).
  const runOnActivity = typeof chatId === 'number' ? onActivity : undefined;
  const requestBase = useMemo<ConversationRequestBase>(() => ({
    entryPoint, fullSystemPrompt, opening, toolSpecs, model, modelStrict, routingMode, pickFallbackModel, windowSources, onDeviceTasks,
    maxTokens, reasoning, runTool, needsConfirm, answerQuestion, stream, persistence, onActivity: runOnActivity, evermind, augmentSystemPrompt,
    projectId, chatMode, chatRoster,
  }), [entryPoint, fullSystemPrompt, opening, toolSpecs, model, modelStrict, routingMode, pickFallbackModel, windowSources, onDeviceTasks, maxTokens, reasoning, runTool, needsConfirm, answerQuestion, stream, persistence, runOnActivity, evermind, augmentSystemPrompt, projectId, chatMode, chatRoster]);
  const buildRequest = useCallback(
    (history: BrainMessage[], researchFrom: BrainMessage[], userTurn: Parameters<typeof buildConversationRequest>[3], userTurnMessageId?: number, turnInjected = false) =>
      buildConversationRequest(requestBase, history, researchFrom, userTurn, userTurnMessageId, turnInjected),
    [requestBase],
  );

  const bindContinuation = useContinuation(persistence, prepareRun);
  /**
   * Start a run on `id`: the request this hook builds, with the host's run-time parts
   * (`prepareRun`) laid over it. Resolves when the run settles, or at once when
   * `prepareRun` refuses (its message becomes the conversation's error).
   */
  const launch = useCallback(async (id: RunKey, request: BrainRunRequest, draftSend: DraftSend | null = null): Promise<void> => {
    launchingRef.current.add(id);
    try {
      let extra: Partial<BrainRunRequest> | null = null;
      // `prepareRun` is a chat-row seam (its tools write that chat's ledger): a session-keyed conversation has none.
      if (prepareRun && typeof id === 'number') {
        try {
          extra = await prepareRun(id);
        } catch (e) {
          if (chatIdRef.current === id) setLocalError(e instanceof Error ? e.message : 'Could not start the run.');
          return;
        }
      }
      // A Stop while this run got ready (its send persisting, the host preparing): it never
      // starts, and an answer row says so — or a reopened chat would start it after all.
      if (cancelledLaunchRef.current.delete(id) || draftSend?.cancelled) {
        const row = await stopBeforeStart(id, id, persistence, undefined, extra?.runId ?? request.runId);
        if (row) updateMessages(id, (prev) => [...prev, row]);
        return;
      }
      if (draftSend) endDraftSend(draftSend); // the run starts: a Stop on the draft no longer cancels this send's launch - the door's token-scoped stop ends the run
      if (typeof id === 'number') bindContinuation(id); // direction the run never reads becomes this chat's next turn (a session key has no chat to continue)
      await startRun(id, { ...request, ...extra });
    } finally {
      launchingRef.current.delete(id);
      cancelledLaunchRef.current.delete(id);
    }
  }, [prepareRun, persistence, updateMessages, bindContinuation, endDraftSend]);

  const send = useCallback(
    async (text: string, opts?: { addressedTo?: DirectedRecipient | DirectedGroup | readonly DirectedRecipient[] | null; attachments?: ChatInputAttachment[]; draft?: DraftToken; injected?: boolean }): Promise<boolean> => {
      const trimmed = text.trim();
      // Busy only for THIS chat: a run in flight elsewhere never blocks this one.
      if (!trimmed || sendingRef.current.has(chatId) || isLive(chatId)) return false;
      // A message addressed to a participant (an invited agent/human) is a chat
      // turn for THEM, not a directive for the BRAIN — persist it, but don't run
      // the agent loop. `null`/omitted means the BRAIN (existing behavior).
      const addressedTo = opts?.addressedTo ?? null;

      // Claimed before a draft's row exists, so a double-submit cannot mint two chats.
      const origin = chatId;
      markSending(origin, true);
      // On screen NOW, not when the row is saved (the files this turn carries are the composer's, or its own).
      openPending(origin, trimmed, opts?.attachments ?? pendingAttachments);
      let id: RunKey | null = chatId;
      // A tokenless send from a draft is the draft on screen's (the one `ensureChatId` would adopt); a Stop on THAT draft
      // reaches this send, and only this send's entry (`launchCancel.ts`).
      const draft = opts?.draft ?? (id == null && chatIdRef.current == null ? drafts?.adopt() : undefined);
      const draftSend = id == null && draft != null ? beginDraftSend(draft) : null;
      if (id == null) {
        try {
          id = (await ensureChatId?.(draft)) ?? null;
        } catch {
          id = null;
        }
        // A Stop while the draft's row was being created is this chat's Stop.
        const cancelled = cancelledLaunchRef.current.delete(origin);
        if (id == null) {
          if (draftSend) endDraftSend(draftSend);
          markSending(origin, false);
          closePending(origin);
          setLocalError('Could not start a chat.');
          return false;
        }
        if (cancelled) cancelledLaunchRef.current.add(id);
        if (draftSend) draftSend.chat = id;
        markSending(id, true);
        markSending(origin, false);
        rekeyPending(origin, id); // the draft's turn follows the chat its send created
      }
      const runChatId: RunKey = id;
      const stillOpen = () => chatIdRef.current === runChatId || chatIdRef.current === origin;
      // Claim the auto-reply guard for this chat: a user-driven send must not be
      // re-answered by the trailing-user-message auto-reply effect.
      autoRepliedChatIdRef.current = runChatId;

      // An explicit opts.attachments (a turn queued while the composer still held them —
      // by the time a queued turn sends, the composer snapshot has moved on) wins over
      // the live composer snapshot. Exactly this turn's OWN files leave the composer as the send
      // STARTS (by key: a held turn flushed while a new file is pending leaves that file where it
      // is, and one whose files already left is a no-op). A failed send puts back only the files
      // it took from the composer itself; a turn GIVEN its files is restored by whoever gave
      // them (`restoreAttachments`), which may instead keep the turn for later.
      const given = opts?.attachments !== undefined;
      let attachments: ChatInputAttachment[] = [];

      // Model-visible content: images as `image_url` vision parts, attachments the host can read inlined as text under
      // the mention budget, anything else a link (`attachmentContent.ts`). Resolved BEFORE the persist: the row records
      // the text the model read, so the next run's transcript, a retry and a reload re-send it. Never rejects.
      // Persisted/display content stays text-only: every attachment shows as a link. The ONE composition (`composeUserTurn`).
      try {
        attachments = [...(opts?.attachments ?? pendingAttachments)];
        composer.take(attachments);
        setLocalError('');
        const { displayContent, turn } = await composeUserTurn(trimmed, attachments, persistence);
        // An injected turn (a Resume continuation) is saved marked, so no run ever reads it as the person's words (`injectedTurn.ts`).
        const metadata = withDirectedMetadata(directedRecipientList(addressedTo), opts?.injected ? withInjectedMeta(turn.meta) : turn.meta);
        const [userMsg] = await persistence.sendMessages(runChatId, [{ role: 'user', content: displayContent, metadata }]);
        // One batch: the saved row joins the transcript and the optimistic one leaves it.
        updateMessages(runChatId, (prev) => [...prev, userMsg]);
        closePending(runChatId);
        // The chat-row hooks (activity, auto-title, an addressed agent's reply) belong to a chat with a row: a session key has none.
        if (typeof runChatId === 'number') {
          onActivity?.(runChatId);
          // First user turn of this chat → let the host auto-name it from the topic and capture the ORIGINAL REQUEST.
          // The RAW typed text (`trimmed`) names it; the COMPOSED text (`displayContent`) keeps the references/attachments.
          if (messages.length === 0) onFirstUserTurn?.(runChatId, trimmed, displayContent);
          // Addressed to a participant, not the BRAIN: the turn is posted to the chat (visible to everyone) and the BRAIN
          // loop stays idle. The auto-reply guard was already claimed above, so a later reload won't answer it either.
          if (addressedTo) {
            await requestAddressedReplies({
              persistence,
              chatId: runChatId,
              addressedTo,
              onReply: (reply) => {
                updateMessages(runChatId, (prev) => (reply.id != null && prev.some((m) => m.id === reply.id) ? prev : [...prev, reply]));
                onActivity?.(runChatId);
              },
              onError: (message) => { if (stillOpen()) setLocalError(message); },
            });
            return true;
          }
        }
        // A stop with nothing running is kept as the person's answer and starts nothing (an
        // attachment is work: the reload reads the text with its links, so it runs too); a
        // Stop pressed while this send got ready drops the launch.
        const runs = attachments.length > 0 || startsRun(trimmed);
        // The row IS saved: a run that fails to start/finish (a host's run.failed) shows its error - never restores the text, which would send a second row.
        if (runs) await launch(runChatId, buildRequest(messages, messages, turn.content, userMsg?.id, opts?.injected === true), draftSend).catch((err: unknown) => { if (stillOpen()) setLocalError(err instanceof Error ? err.message : 'Run failed'); });
        return true;
      } catch (e) {
        // Saving the turn failed (an expired token): NOT saved. Files go back to the SHOWING composer, like the text.
        closePending(runChatId); // the turn goes back to the composer: it must not also stay in the transcript
        if (!given) composer.restore(attachments);
        if (stillOpen()) setLocalError(e instanceof Error ? e.message : 'Send failed');
        return false;
      } finally {
        cancelledLaunchRef.current.delete(runChatId);
        if (draftSend) endDraftSend(draftSend);
        markSending(runChatId, false);
        closePending(runChatId); // whichever way it ended, nothing of this send stays pending
      }
    },
    [persistence, chatId, markSending, openPending, closePending, rekeyPending, composer.take, composer.restore, pendingAttachments, messages, ensureChatId, drafts, buildRequest, launch, onActivity, onFirstUserTurn, updateMessages, beginDraftSend, endDraftSend],
  );

  const replyToTrailingTurn = useCallback((id: RunKey, last: BrainMessage) => {
    setLocalError('');
    void launch(id, buildRequest(messages.slice(0, -1), messages, userTurnContentOf(last), last.id, isInjectedTurnMetadata(last.metadata)));
  }, [messages, buildRequest, launch]);
  useAutoReplyTrailingTurn({ chatId, enabled: !hostTranscript, loadingMessages, localSending, messages, repliedRef: autoRepliedChatIdRef, reply: replyToTrailingTurn });

  const retryLastTurn = useCallback((): boolean => {
    if (chatId == null || sendingRef.current.has(chatId) || isLive(chatId)) return false;
    const index = unansweredTurnIndex(messages);
    if (index < 0) return false;
    const turn = messages[index];
    // A turn for a participant is theirs to answer, never the Brain's.
    if (isDirectedToParticipant(turn)) return false;
    autoRepliedChatIdRef.current = chatId;
    setLocalError('');
    clearRunError(chatId);
    void launch(chatId, buildRequest(messages.slice(0, index), messages, userTurnContentOf(turn), turn.id, isInjectedTurnMetadata(turn.metadata)));
    return true;
  }, [chatId, messages, buildRequest, launch]);

  const resolveConfirm = useCallback((ok: boolean) => {
    if (chatId != null) resolveRunConfirm(chatId, ok);
  }, [chatId]);

  const clearError = useCallback(() => {
    setLocalError('');
    clearRunError(chatId);
  }, [chatId]);

  const stop = useCallback((draft?: DraftToken) => stopConversation(chatId, draft), [chatId, stopConversation]);

  const buildTriageReport = useCallback(
    (agentLabel?: string, surface?: string) =>
      buildBrainTriageReport({
        capturedAt: new Date().toISOString(),
        events: [...getRunTrace(chatId), ...getRunWorkflow(chatId)],
        messages,
        chatId: typeof chatId === 'number' ? chatId : null,
        agentLabel,
        surface,
        configuredModel: model,
        error: localError || snapshot.error,
      }),
    [chatId, messages, localError, snapshot.error, model],
  );

  const contextUsage = useMemo(() => contextUsageOf(messages, snapshot.trace), [messages, snapshot.trace]);

  return {
    messages,
    pendingTurn: pending.pendingTurn,
    announceTurn,
    servedBy: pending.servedBy,
    loadingMessages,
    reloadMessages,
    // A turn that is only announced (its host's pre-send stage is running) already counts as in flight: the transcript shows
    // the same waiting row it shows between turns from the moment the person submits.
    sending: localSending || isLive(chatId) || pending.pendingTurn != null,
    runLive: isLive(chatId),
    error: localError || snapshot.error,
    // What the user can DO about `error` (reconnect / upgrade / add a card), when the failure was actionable.
    // Only meaningful for a RUN error — a local error (e.g. a failed rename) has no gateway verdict behind it.
    errorAction: localError ? null : snapshot.errorAction,
    streamingText: snapshot.streamingText,
    activity: snapshot.activity,
    ratings,
    pendingAttachments,
    attachmentChips,
    uploading,
    send,
    retryLastTurn,
    stop,
    rateMessage,
    ratingNotice,
    clearRatingNotice,
    attach: composer.attach,
    removeAttachment: composer.remove,
    restoreAttachments: composer.restore,
    setError: setLocalError,
    clearError,
    pendingConfirm: snapshot.pendingConfirm,
    resolveConfirm,
    hasTrace: snapshot.hasTrace,
    trace: snapshot.trace,
    contextUsage,
    // Connected providers the gateway couldn't use this run (e.g. an expired Claude subscription) — a mounted view
    // renders a passive "reconnect your account" banner off this. Empty when everything resolved.
    byoUnresolved: snapshot.byoUnresolved,
    providerCap: snapshot.providerCap,
    buildTriageReport,
  };
}

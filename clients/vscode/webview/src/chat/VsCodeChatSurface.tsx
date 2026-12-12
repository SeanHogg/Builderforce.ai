/**
 * THE EDITOR'S CHAT SURFACE — the conversation, as one surface of the one canvas.
 *
 * ── WHAT IT IS NOW ───────────────────────────────────────────────────────────────
 * This used to be a whole webview: its own bundle, its own panel, its own tab, sitting
 * beside a separate Creation Canvas tab. That said a chat and a canvas were different
 * kinds of place, which the product does not believe — `frontend/src/lib/canvasSurfaces.ts`
 * has declared chat "the zero-object case of the board" since the surface registry
 * landed. The editor now renders ONE panel whose centre is whichever surface you are
 * on, and this component is what the canvas draws when that surface is `chat`, handed
 * in through `CreationCanvas`'s `hostSurfaces` prop.
 *
 * ── WHY THE EDITOR SUPPLIES ITS OWN INSTEAD OF USING THE WEB'S ───────────────────
 * The web's `CanvasChatSurface` renders a transcript driven by `runCreationCanvasAi`,
 * which runs the turn in the page. That is the wrong runtime here, and the difference
 * is the whole point of the extension: runs execute in the EXTENSION HOST
 * (`src/brainRunHost.ts`), so closing the tab does not kill the agent editing your
 * files, and the tools it calls reach the real workspace — local file writes, the
 * problems list, the repository, auto-approve, the pending-changes rail.
 *
 * That runtime cannot be reached from inside a shared web component, and it should not
 * be: the web has no extension host to talk to. So the canvas keeps the board, the
 * surface switcher, the session, the palette and every other surface, and hands ONE of
 * them to the host. It is one surface implemented differently, not a second canvas.
 *
 * ── WHY IT MOUNTS ITS OWN COMPOSER ───────────────────────────────────────────────
 * For the same reason. The canvas's composer is wired to the in-page runtime, so
 * `CreationCanvas` stands it down while a host surface is on screen (see
 * `hostOwnsSurface` there) — two inputs that started different kinds of run would be
 * the worst of both. This surface mounts the SAME shared `BrainComposer`
 * (`VsCodeComposer`), wired to the host's runtime instead.
 *
 * ── HOW IT IS BUILT ──────────────────────────────────────────────────────────────
 * The body is THE shared `AiSurface` (header · rail · thread or empty state · notices ·
 * footer), each slot a shared part bound here. This file is the container: the state
 * and its wiring live in sibling hooks (`useChatOpening`, `useChatMemory`,
 * `useTicketRail`, `useChatAudience`, `useChatSend`, `useCopyDiagnostics`,
 * `useSessionActions`, `useHostIntents`) and the presentational pieces beside them.
 *
 * ── WHAT RE-RENDERS WHEN ─────────────────────────────────────────────────────────
 * The composer's text lives in an external draft store (`useComposerDraftStore`), not in this
 * component's state: a keystroke re-renders the textarea and its typeahead and nothing above
 * them. A streamed token does re-render this component (it reads the run snapshot), but every
 * group handed to the memoized transcript, rail and composer is a stable value, so only the
 * transcript's live row moves.
 */

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  useBrainConversation,
  useBrainConfig,
  useComposerDraftStore,
  effortProfile,
  useToolConfirmationGate,
  reasoningForRun,
  lastServedModel,
  serverChatIdOf,
  parseComposerCommandRow,
  localAgentIdOf,
  type BrainMessage,
  type ChatRosterAgent,
} from '@seanhogg/builderforce-brain-embedded';
import { AiSurface, ComposerCommandReply, PendingQuestionBanner, SurfaceFooter, ToolConfirmBar, useUserPromptHistory } from '@seanhogg/builderforce-brain-ui';
import { usePendingQuestion } from './usePendingQuestion';
import { usePrefetchChips } from './usePrefetchChips';
import { authedFetch } from '../bridge/authedFetch';
import { getToken, post, refreshToken, type InitData } from '../bridge/vscodeBridge';
import { setHostRunContext } from '../run/hostRunDriver';
import { autoApprovePersistence } from '../run/autoApprove';
import { makeT, promptMenuLabels, ratingFailureLabelOf, timelineLabels, toolConfirmLabels } from './chatLabels';
import { EditorEmptyState } from './editorStarters';
import { SubagentStrip } from './SubagentStrip';
import { useChatAudience } from './useChatAudience';
import { useChatMemory } from './useChatMemory';
import { useChatSend } from './useChatSend';
import { useChatInterruptedResume } from './useChatInterruptedResume';
import { useAssociatedProject } from './useAssociatedProject';
import { useChatOpening } from './useChatOpening';
import { useComposerModels } from './useComposerModels';
import { useCopyDiagnostics } from './useCopyDiagnostics';
import { useHostIntents } from './useHostIntents';
import { useRunShaping } from './useRunShaping';
import { useChatVisibility, useSessionActions } from './useSessionActions';
import { useTicketRail } from './useTicketRail';
import { useChatHistoryView } from './useChatHistoryView';
import { useVsCodeChats } from './useVsCodeChats';
import { VsCodeChatHeader } from './VsCodeChatHeader';
import { VsCodeChatHistory } from './VsCodeChatHistory';
import { VsCodeChatNotices } from './VsCodeChatNotices';
import { railHasContent, VsCodeChatRail } from './VsCodeChatRail';
import { VsCodeChatThread } from './VsCodeChatThread';
import { VsCodeComposer } from './VsCodeComposer';
import { useComposerCommands } from './useComposerCommands';

const HISTORY_ID = 'bf-chat-history';

export function VsCodeChatSurface({ init }: { init: InitData }) {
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

  // Auto-approve skips the per-action confirm prompt. The gate is the SHARED hook (the
  // flag is read through a REF, because a run's tool loop captures `needsConfirm` at run
  // START). Persisted per surface policy: off by default in the editor, where a mutating
  // tool touches the real working tree; `defaultOn` carries the SETTING so a change
  // reaches an open panel. The predicate itself is evaluated by the host
  // (`nativeNeedsConfirm`); this panel owns the switch and tells the host when it moves.
  const autoApproveSetting = init.autoApproveDefault ?? false;
  const { autoApprove, setAutoApprove: setAutoApproveMode, answerQuestion: autoAnswerQuestion } = useToolConfirmationGate({
    isMutating: () => true,
    persistence: useMemo(() => autoApprovePersistence(autoApproveSetting), [autoApproveSetting]),
    defaultOn: autoApproveSetting,
  });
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

  // Which models this tenant may run, which one is in force and who pays for it. Keyed on
  // the host's bundle, not on `t` (rebuilt every render), so the catalogue fetch re-runs
  // on a new init frame rather than on every keystroke.
  const paidCostDetail = useMemo(
    () => promptMenuLabels(makeT(init.labels), init.modelLabels).paidCostDetail,
    [init.labels, init.modelLabels],
  );
  const models = useComposerModels(init, apiReq, paidCostDetail);
  const { modelSurface, composerModels } = models;
  // The host runs the loop, so it needs what only this panel knows: WHICH chat it shows,
  // the Auto-mode switch, the picker's surface (the host's stall failover ordering) and the
  // persona's model (the host decides whether it applies).
  useEffect(() => {
    // Only an agent the host lists AND found installed runs locally; a stale pick falls through to the Brain.
    const picked = localAgentIdOf(persona);
    const localAgent = picked && init.localAgents?.some((a) => a.id === picked && a.available) ? picked : undefined;
    setHostRunContext({
      chatId, autoApprove, modelSurface,
      ...(personaModelId ? { personaModel: personaModelId } : {}),
      ...(localAgent ? { localAgent } : {}),
    });
  }, [chatId, autoApprove, modelSurface, personaModelId, persona, init.localAgents]);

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
  const { ticketAdapter, ticketRefresh, linkTicket } = rail;
  // A host intent switches chat the way a row does: History closes onto it.
  // A seed with `send` bumps this; the effect below submits once the seeded chat + draft have rendered.
  const [seedSendToken, setSeedSendToken] = useState(0);
  const requestSeedSend = useCallback(() => setSeedSendToken((n) => n + 1), []);
  useHostIntents({ persistence, projectId: init.project?.id ?? null, setChatId: openChat, setInput: draftStore.set, reloadChats, linkTicket, requestSend: requestSeedSend, t });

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
  // `/` commands are answered by the HOST before the turn door (never a model turn); the `/` menu's Actions tab.
  const composerCommands = useComposerCommands({
    init, draftStore, submit, seed: pickStarter, persistence, ensureChatId, reloadMessages: conv.reloadMessages, messages: conv.messages,
  });
  const { queueOr } = composerCommands;
  // "Send again" on a command's row runs the command again (its reply row has nothing to send); never a model turn.
  const runCommandAgain = composerCommands.run;
  const replayAny = useCallback((message: BrainMessage) => {
    const row = parseComposerCommandRow(message);
    if (!row) replayMessage(message);
    else if (row.kind === 'input') runCommandAgain(message.content);
  }, [replayMessage, runCommandAgain]);
  // The seed's auto-send goes through the composer's one submit (the `/` command check + the turn door), never a second path.
  const submitSeed = composerCommands.submit;
  useEffect(() => {
    if (seedSendToken > 0) submitSeed();
    // Fires on a new token only: `submitSeed` changes identity every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedSendToken]);
  const queueOrCommand = useMemo(() => queueOr(queueAfter), [queueOr, queueAfter]);

  // The groups the memoized composer and rail are handed: one identity until what is in them moves, so a streamed token
  // (which re-renders this component) leaves them alone.
  const modeControl = useMemo(() => ({ value: chatMode, onChange: selectMode }), [chatMode, selectMode]);
  const memoryControl = useMemo(() => ({ enabled: memoryEnabled, onChange: setMemoryEnabled }), [memoryEnabled, setMemoryEnabled]);
  const autoModeControl = useMemo(() => ({ enabled: autoApprove, onChange: setAutoApproveMode }), [autoApprove, setAutoApproveMode]);
  const onNewChat = useCallback(() => openChat(null), [openChat]);
  const menuActions = useMemo(() => [
    { id: 'copy-chat-diagnostics', label: t('app.copyChat', 'Copy chat diagnostics (plan + usage + identity + Evermind state + transcript)'), disabled: !canCopy, onChoose: copyTranscript },
    { id: 'connection-diagnostics', label: t('app.diagnostics', 'Run connection diagnostics'), onChoose: () => post('diagnose') },
  ], [t, canCopy, copyTranscript]);
  const historyControl = useMemo(() => ({ open: historyOpen, onToggle: toggleHistory, controls: HISTORY_ID }), [historyOpen, toggleHistory]);

  return (
    <AiSurface
      className="bf-app"
      label={t('app.conversation', 'Conversation')}
      header={(
        <VsCodeChatHeader
          running={conv.sending}
          history={historyControl}
          onNewChat={onNewChat}
          bundle={init.labels}
          version={init.extensionVersion}
          // Only where the board is not drawn above the chat (the sidebar view).
          onVisualize={init.boardBeside ? () => post('visualization.open') : undefined}
        />
      )}
      rail={chatId != null && !historyOpen && railHasContent(rail.railChatId, activeChat) && (
        <VsCodeChatRail
          init={init}
          persistence={persistence}
          chatId={chatId}
          serverChatId={serverChatId}
          activeChat={activeChat}
          ticketAdapter={ticketAdapter}
          ticketLabels={rail.ticketLabels}
          spendLabels={rail.spendLabels}
          ticketChatList={rail.ticketChatList}
          onTicketsChanged={rail.onTicketsChanged}
          localRail={rail.localRail}
          railChatId={rail.railChatId}
          liveTickets={rail.liveTickets}
          pendingChangesExtension={rail.pendingChangesExtension}
          railRefresh={audience.railRefresh}
          subagentRoster={audience.subagentRoster}
          chatVisibility={chatVisibility}
          chatIsOwner={chatIsOwner}
          setChatVisibility={setChatVisibility}
        />
      )}
      empty={historyOpen ? (
        <VsCodeChatHistory
          id={HISTORY_ID}
          chats={filteredChats}
          total={total}
          loading={vsChats.loading}
          activeId={chatId}
          titleOf={titleOf}
          runStatus={runStatus}
          rows={rows}
          query={query}
          onQueryChange={setQuery}
          showArchived={showArchived}
          onToggleArchived={toggleArchived}
          onOpenChat={openChat}
          locale={init.locale}
          chatTitleOf={(id) => { const c = chats.find((x) => x.id === id); return c ? titleOf(c) : undefined; }}
          interrupted={interruptedResume}
          bundle={init.labels}
        />
      ) : chatId == null && !conv.pendingTurn ? <EditorEmptyState t={t} onPick={pickStarter} /> : undefined}
      thread={(
        <VsCodeChatThread
          init={init}
          conv={conv}
          chatId={chatId}
          showExecutionSteps={shaping.showExecutionSteps}
          labels={tlLabels}
          modelIdentity={composerModels?.identity}
          onAnswerQuestion={answerQuestion}
          onReplayMessage={replayAny}
          onRunCommand={composerCommands.run}
          revealMessage={reveal}
          prefetch={prefetchChips}
          onResolveDelta={pickStarter}
          renderMessage={composerCommands.renderMessage}
        />
      )}
      notices={(
        <>
          {composerCommands.failure && (
            <ComposerCommandReply reply={composerCommands.failure} labels={composerCommands.labels} menuLabels={composerCommands.menuLabels} commands={composerCommands.commands} onRun={composerCommands.run} onDismiss={composerCommands.dismissFailure} />
          )}
          <VsCodeChatNotices conv={conv} chatsError={vsChats.error} onDismissChatsError={vsChats.clearError} bundle={init.labels} init={init} composerId={composerId} />
        </>
      )}
      footer={(
        <SurfaceFooter
          // The composer belongs in the footer — the prompt is the conversation's
          // input, not header chrome. (#6430 moved it into the header's context
          // slot; that is reverted here.)
          composer={(
            <VsCodeComposer
              composerId={composerId}
              init={init}
              apiReq={apiReq}
              draftStore={draftStore}
              running={conv.sending}
              attachmentChips={conv.attachmentChips}
              uploading={conv.uploading}
              onAttach={conv.attach}
              onRemoveAttachment={conv.removeAttachment}
              contextUsage={conv.contextUsage}
              historyEntries={promptHistory}
              onSubmit={composerCommands.submit}
              onQueue={queueOrCommand}
              sendSteers={sendSteers}
              onStop={stop}
              onPickStarter={pickStarter}
              focusToken={focusToken}
              chatId={chatId}
              projectId={associatedProjectId}
              ensureChatId={ensureChatId}
              chatTickets={rail.typeaheadTickets}
              linkTicket={linkTicket}
              participants={participants}
              mentionable={mentionable}
              hasLiveChildren={liveChildren.length > 0}
              recipient={recipient}
              chooseRecipient={chooseRecipient}
              persona={persona}
              onPersona={setPersona}
              personaAgents={personaAgents}
              queue={queued.items}
              onRemoveQueued={queued.remove}
              mode={modeControl}
              memory={memoryControl}
              shaping={shaping}
              models={models}
              servedModel={servedModel}
              autoMode={autoModeControl}
              session={session}
              // The empty state shows the same starters as tiles.
              suggest={chatId != null}
              menuActions={menuActions}
              commands={composerCommands.commands}
            />
          )}
          // The chat's live sub-agents: who works for whom, and the owner's levers.
          above={<SubagentStrip chatId={chatId} labels={init.labels} liveLabels={tlLabels.live} />}
          confirm={conv.pendingConfirm && (
            <ToolConfirmBar
              req={conv.pendingConfirm}
              onApprove={() => conv.resolveConfirm(true)}
              onDeny={() => conv.resolveConfirm(false)}
              // "Always" turns on auto-approve and lets this one through.
              onApproveAll={() => { setAutoApproveMode(true); conv.resolveConfirm(true); }}
              labels={confirmLabels}
              prefetchLabels={prefetchChips.labels}
              prefetchLabelOf={prefetchChips.labelOf}
            />
          )}
          question={pendingQuestion && (
            <PendingQuestionBanner
              key={pendingQuestion.messageId}
              payload={pendingQuestion.payload}
              labels={askLabels}
              onAnswer={answerQuestion}
              onReveal={revealQuestion}
            />
          )}
        />
      )}
    />
  );
}

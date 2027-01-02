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
 * footer), each slot a shared part bound here. This file is the layout: the state
 * and its wiring live in `useVsCodeChatSurface`, from sibling hooks (`useChatOpening`, `useChatMemory`,
 * `useTicketRail`, `useChatAudience`, `useChatSend`, `useCopyDiagnostics`,
 * `useSessionActions`, `useHostRunBinding`, `useComposerActions`, `useComposerControls`)
 * and the presentational pieces beside them.
 *
 * ── WHAT RE-RENDERS WHEN ─────────────────────────────────────────────────────────
 * The composer's text lives in an external draft store (`useComposerDraftStore`), not in this
 * component's state: a keystroke re-renders the textarea and its typeahead and nothing above
 * them. A streamed token does re-render this component (it reads the run snapshot), but every
 * group handed to the memoized transcript, rail and composer is a stable value, so only the
 * transcript's live row moves.
 */

import { AgentAreasProvider, AiSurface, ComposerCommandReply, PendingQuestionBanner, SurfaceFooter, ToolConfirmBar } from '@seanhogg/builderforce-brain-ui';
import { post, type InitData } from '../bridge/vscodeBridge';
import { pausedInAutoNote } from './chatLabels';
import { EditorEmptyState } from './editorStarters';
import { SubagentStrip } from './SubagentStrip';
import type { PageCommandPort } from './pageCommandPort';
import { VsCodeChatHeader } from './VsCodeChatHeader';
import { VsCodeChatHistory } from './VsCodeChatHistory';
import { VsCodeChatNotices } from './VsCodeChatNotices';
import { railHasContent, VsCodeChatRail } from './VsCodeChatRail';
import { VsCodeChatThread } from './VsCodeChatThread';
import { VsCodeComposer } from './VsCodeComposer';
import { HISTORY_ID, useVsCodeChatSurface } from './useVsCodeChatSurface';

export function VsCodeChatSurface({ init, pageCommands }: { init: InitData; pageCommands: PageCommandPort }) {
  const {
    t, composerId, vsChats, draftStore, tlLabels, confirmLabels, prefetchChips, shaping, apiReq, conv, serverChatId, rail, audience,
    interruptedResume, servedModel, promptHistory, session, pickStarter, persistence, chatId, chats, activeChat, ensureChatId, runStatus,
    titleOf, historyOpen, openChat, rows, query, setQuery, showArchived, toggleArchived, filteredChats, total, chatVisibility,
    setChatVisibility, chatIsOwner, associatedProjectId, persona, setPersona, personaAgents, setAutoApproveMode, models, composerModels,
    ticketAdapter, linkTicket, participants, liveChildren, mentionable, recipient, chooseRecipient, queued, stop, answerQuestion,
    sendSteers, pendingQuestion, askLabels, reveal, revealQuestion, composerCommands, sessionAgents, replayAny, queueOrCommand,
    agentNotice, dismissAgentNotice, modeControl, memoryControl, autoModeControl, onNewChat, menuActions, historyControl, focusToken,
  } = useVsCodeChatSurface({ init, pageCommands });

  const surface = (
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
          <VsCodeChatNotices conv={conv} chatsError={vsChats.error} onDismissChatsError={vsChats.clearError} agentNotice={agentNotice} onDismissAgentNotice={dismissAgentNotice} bundle={init.labels} init={init} composerId={composerId} />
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
              sessionAgents={sessionAgents}
            />
          )}
          // The chat's live sub-agents: who works for whom, and the owner's levers.
          above={<SubagentStrip chatId={chatId} labels={init.labels} liveLabels={tlLabels.live} />}
          confirm={conv.pendingConfirm && (
            <ToolConfirmBar
              req={conv.pendingConfirm}
              {...pausedInAutoNote(conv.pendingConfirm)}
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
  return <AgentAreasProvider areas={audience.areas}>{surface}</AgentAreasProvider>;
}

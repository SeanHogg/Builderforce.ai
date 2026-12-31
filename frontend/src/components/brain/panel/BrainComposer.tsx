import { useMemo, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  PersonaPicker, RecipientPicker, stringsFrom, useUserPromptHistory,
  DEFAULT_PERSONA_PICKER_LABELS, DEFAULT_RECIPIENT_PICKER_LABELS,
} from '@seanhogg/builderforce-brain-ui';
import { lastServedModel, useDraftText, useRunPause, type DirectedRecipient } from '@seanhogg/builderforce-brain-embedded';
import { ChatInput } from '@/components/ChatInput';
import { PreviewPickChips } from '@/components/builder/PreviewPickChip';
import { useSpendPreviewPicksOnSettle } from '@/lib/workspace/previewPick';
import { BrainCapabilityPicker } from '@/components/brain/BrainCapabilityPicker';
import { useLocalizedModalities } from '@/lib/useModalityCopy';
import AssigneeHovercard from '../../workforce/AssigneeHovercard';
import { useBrainPanel } from './BrainPanelContext';
import { buildWebFailover } from '@/lib/brain/failoverControl';
import { modeVocabularyFor } from '@/lib/brain/useChatModeCopy';
import { useLabelLookup } from '@/i18n/useLabelLookup';

/** brain-ui's canonical "Acting as" / "To" picker keys → the web catalog (module scope: memo deps). */
const PERSONA_PATH: Readonly<Record<string, string>> = {
  actingAs: 'brain.actingAs', title: 'brain.personaAria', defaultBrain: 'brain.defaultBrain',
  personas: 'brain.personas', assignedAgents: 'brain.assignedAgents',
};
const RECIPIENT_PATH: Readonly<Record<string, string>> = {
  to: 'brain.to', title: 'brain.recipientPickerTitle', brain: 'brain.brainRecipient',
  brainHint: 'brain.brainRecipientHint', agentHint: 'brain.agentRecipientHint', humanHint: 'brain.humanRecipientHint',
};
const personaPath = (key: string): string | undefined => PERSONA_PATH[key];
const recipientPath = (key: string): string | undefined => RECIPIENT_PATH[key];

/** A recipient's avatar inside the shared hovercard — module scope, so its identity never changes. */
function renderRecipientAvatar(r: DirectedRecipient, avatar: ReactNode) {
  return (
    <AssigneeHovercard selectValue={r.kind === 'agent' ? `c:${r.ref}` : `u:${r.ref}`}>{avatar}</AssigneeHovercard>
  );
}

/**
 * The Brain panel's binding of its controller (`useBrainPanel`) onto THE web composer,
 * `ChatInput` — nothing of the composer itself is re-implemented here, only which panel
 * state feeds which prop, plus the panel's own context controls (preview picks, "Acting
 * as", capability, "To"). One instance for both the pre-chat and active-chat states:
 * sending from the empty state creates the chat through conv.ensureChatId, and selecting
 * a capability can still seed and focus this same input.
 */
export function BrainComposer() {
  const {
    chats,
    conv,
    draftStore,
    handleQueueAfter,
    sendSteers,
    composerCommands,
    buildDiagnostics,
    recipient,
    chooseRecipient,
    participants,
    queued,
    stopTurn,
    repoContext,
    prefs,
    modelOptions,
    modelIdentity,
    autoApprove,
    setAutoApproveMode,
    chatMode,
    selectMode,
    memory,
    consolidation,
    ticketables,
    handleTicketTag,
    composerFocusToken,
    composerId,
    modeGate,
    persona,
    capabilitySurface,
    capabilityId,
    selectCapability,
    ctxProjectId,
  } = useBrainPanel();
  const tBrain = useTranslations('brain');
  // One function per change, not per render: the composer is memoized on it.
  const queueOr = composerCommands.queueOr;
  const onQueue = useMemo(() => queueOr(handleQueueAfter), [queueOr, handleQueueAfter]);
  // The box's text is read HERE only: the panel above does not re-render per key.
  const input = useDraftText(draftStore);
  // The elements picked in a preview ride the turn's context (`useWorkspaceBrainContext`);
  // the turn that carried them spends them.
  useSpendPreviewPicksOnSettle(conv.sending);
  const localizedModalities = useLocalizedModalities();
  // The model the next turn will really use while the selection is `auto`: the one
  // that last ANSWERED here (the editor composer's `servedModel`), so the `/` menu
  // names what is running instead of a bare "Auto".
  const effectiveModel = useMemo(() => lastServedModel(conv.messages), [conv.messages]);
  // Up / Down in the box recall what the person sent in this chat.
  const historyEntries = useUserPromptHistory(conv.messages);
  // The chat's live run can be held at its next step boundary and resumed from there (`useRunPause`).
  const pause = useRunPause(chats.activeChatId);
  // The Status tab reads the Evermind of the project this chat is about.
  const account = useMemo(() => ({ projectId: ctxProjectId ?? null }), [ctxProjectId]);
  // PRD 51 D3: the shared failover control in the Agents tab, bound to the account preference.
  const { failover: failoverSettings, setFailover } = prefs;
  const failover = useMemo(() => buildWebFailover(failoverSettings, setFailover, (key) => tBrain(key as never)), [failoverSettings, setFailover, tBrain]);
  const personaLookup = useLabelLookup(personaPath);
  const personaLabels = useMemo(() => stringsFrom(DEFAULT_PERSONA_PICKER_LABELS, personaLookup), [personaLookup]);
  const recipientLookup = useLabelLookup(recipientPath);
  const recipientLabels = useMemo(() => stringsFrom(DEFAULT_RECIPIENT_PICKER_LABELS, recipientLookup), [recipientLookup]);

  return (
    <ChatInput
      value={input}
      onChange={draftStore.set}
      historyEntries={historyEntries}
      // A line that is a `/` command is recorded and run in-page; anything else is the turn door's Send.
      onSubmit={composerCommands.submit}
      // A message typed mid-run steers the run; this is the explicit way to hold it for after (a command never waits behind a run).
      onQueue={onQueue}
      // The `/` typeahead and the menu's Actions tab: the same commands the editor offers.
      commands={composerCommands.commands}
      getDiagnostics={conv.hasTrace ? buildDiagnostics : null}
      // Send's verb is read from the predicate the door decides with, so it never promises a steer
      // the turn will not get (a participant, a turn behind held ones, a file the run cannot read,
      // a run being stopped).
      sendSteers={sendSteers}
      // A builder's chat is about changing the thing on screen, so it says so.
      placeholder={recipient ? tBrain('messageParticipant', { name: recipient.name }) : tBrain(capabilitySurface === 'build' ? 'messagePlaceholderBuild' : 'messagePlaceholder')}
      running={conv.sending}
      onStop={stopTurn}
      // Pause / Resume beside Stop: the run store's ONE control, the editor's composer passes the same.
      pause={pause}
      queued={queued}
      onAttach={conv.attach}
      onAddContext={repoContext.onAddContext}
      webBrowsing={prefs.webBrowsing}
      onWebBrowsingChange={prefs.setWebBrowsing}
      effort={prefs.effort}
      onEffortChange={prefs.setEffort}
      thinking={prefs.thinking}
      onThinkingChange={prefs.setThinking}
      executionSteps={prefs.showExecutionSteps}
      onExecutionStepsChange={prefs.setShowExecutionSteps}
      accountSettingsHref="/settings"
      modelSelection={prefs.modelSelection}
      modelOptions={modelOptions}
      modelIdentity={modelIdentity}
      // The workspace panel is a signed-in surface (the guest panel passes false): the Agents tab plans with the account's tier.
      signedIn
      effectiveModel={effectiveModel}
      account={account}
      onModelSelectionChange={prefs.setModelSelection}
      failover={failover}
      composerId={composerId}
      modeGate={modeGate}
      autoMode={autoApprove}
      onAutoModeChange={setAutoApproveMode}
      // Chat | Work moved into the composer's `/` menu, which names the armed mode on
      // its trigger. One control less in a row that a phone could not fit, and the two
      // surfaces that have this setting now render it from the same place.
      chatMode={chatMode}
      onChatModeChange={selectMode}
      modeVocabulary={modeVocabularyFor(capabilitySurface)}
      // Memory and the consolidate/fork actions live in that same `/` menu, for the
      // same reason and on both surfaces: three pills that were inert for most of a
      // chat's life used to sit between the mode control and Send.
      memoryEnabled={memory.memoryEnabled}
      onMemoryChange={memory.toggleMemory}
      memoryUnavailableReason={memory.evermindProjectId == null ? tBrain('memoryUnavailable') : undefined}
      canConsolidate={consolidation.canConsolidate}
      consolidating={consolidation.consolidating}
      forking={consolidation.forking}
      onConsolidate={consolidation.consolidate}
      onFork={consolidation.fork}
      showVoice
      pendingAttachments={conv.attachmentChips}
      onRemoveAttachment={conv.removeAttachment}
      mentionables={participants}
      onMention={chooseRecipient}
      ticketables={ticketables}
      onTicketTag={handleTicketTag}
      focusToken={composerFocusToken}
      contextUsage={conv.contextUsage}
      contextControls={<>
        {/* What the next request is about, when elements were picked in the preview. */}
        <PreviewPickChips />
        {/* "Acting as" and "To" are the shared brain-ui pickers — the SAME controls the
            editor's composer renders, so the two surfaces offer and word them alike.
            "Acting as" hides itself until there is someone else to act as, or the
            person already moved off the project's own persona (`quietAt`). */}
        <PersonaPicker
          value={persona.personaSel}
          onChange={persona.choosePersona}
          modalities={localizedModalities}
          agents={persona.personaAgents}
          labels={personaLabels}
          quietAt={persona.dockedPersona}
        />
        {chats.activeChatId != null && capabilityId != null && <BrainCapabilityPicker surface={capabilitySurface} value={capabilityId} onSelect={selectCapability} layout="compact" disabled={conv.sending} />}
        {/* WHO YOU ARE ADDRESSING, with their personality. The shared hovercard showed
            on /settings, the Workforce card and task-assignee chips — everywhere except
            the surface where you actually choose which agent to talk to. It reads the
            same provider map (mounted once in BrainPanel) and self-hides for a participant
            with no personality on file, so nothing changes for anyone who has not set one.
            The picker self-hides in a chat with no participants. */}
        <RecipientPicker
          participants={participants}
          recipient={recipient}
          onChoose={chooseRecipient}
          labels={recipientLabels}
          renderAvatar={renderRecipientAvatar}
        />
      </>}
    />
  );
}

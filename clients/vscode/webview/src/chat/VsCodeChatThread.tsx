/**
 * The chat surface's THREAD slot: the shared `<BrainTimeline>` inside the editor's
 * translation wiring, judging "mine vs a teammate's" against the signed-in viewer.
 * Extracted from `VsCodeChatSurface` (the container) — the transcript and what it
 * needs to translate live here together.
 */
import { useMemo, type ComponentProps } from 'react';
import type { useBrainConversation } from '@seanhogg/builderforce-brain-embedded';
import { BrainConversationView, ownMessageOf } from '@seanhogg/builderforce-brain-ui';
import type { InitData } from '../bridge/vscodeBridge';
import { makeT } from './chatLabels';
import { diagramFences } from './diagramFences';
import { useViewerId } from './useViewerId';
import { useHostAttachmentDownload } from './attachmentDownload';
import { VsCodeTranslationProvider } from './VsCodeTranslationProvider';
import { RunDeltaFootersProvider, renderRunDeltaAfter, useRunDeltaCards } from './runDelta/useRunDeltaCards';

type TimelineProps = ComponentProps<typeof BrainConversationView>;

export interface VsCodeChatThreadProps {
  init: InitData;
  conv: ReturnType<typeof useBrainConversation>;
  chatId: number | null;
  /** The person's "Show execution steps" choice (`useRunShaping`, default ON). */
  showExecutionSteps: boolean;
  labels: TimelineProps['labels'];
  modelIdentity: TimelineProps['modelIdentity'];
  onAnswerQuestion: TimelineProps['onAnswerQuestion'];
  onReplayMessage: TimelineProps['onReplayMessage'];
  /** A typed command's "send again" re-runs it as a command (`useComposerCommands().run`), never as a model turn. */
  onRunCommand: TimelineProps['onRunCommand'];
  revealMessage: TimelineProps['revealMessage'];
  prefetch: TimelineProps['prefetch'];
  /**
   * *Resolve* seeds the shared fix directive into the composer draft (the surface's
   * `pickStarter` → `draftStore.set` — the same seed path the host's `seed` intent uses).
   * The user reviews and sends; never auto-sends (PRD 41 "Fix with agent").
   */
  onResolveDelta: (text: string) => void;
  /** Draws a composer command's rows (the typed line, the host's reply); `undefined` for any other message (brain-ui `ComposerCommandRows`). */
  renderMessage: TimelineProps['renderMessage'];
}

export function VsCodeChatThread({ init, conv, chatId, showExecutionSteps, labels, modelIdentity, onAnswerQuestion, onReplayMessage, onRunCommand, revealMessage, prefetch, onResolveDelta, renderMessage }: VsCodeChatThreadProps) {
  // The signed-in user (the token's subject) is the viewer: a teammate's message is offered for translation, the viewer's own never.
  const viewerId = useViewerId();
  const isOwnMessage = useMemo(() => ownMessageOf(viewerId), [viewerId]);
  // The run delta card at the end of each run, and its details panel (PRD 41 §C11).
  const runDelta = useRunDeltaCards(chatId, conv.messages, { onResolve: onResolveDelta });
  const downloadAttachment = useHostAttachmentDownload(init.labels);
  // Replies may carry ```mermaid / ```chart / ```chart3d blocks; drawn inline with the editor's copy.
  const fences = useMemo(() => diagramFences(init.labels), [init.labels]);
  return (
    <VsCodeTranslationProvider init={init}>
      <RunDeltaFootersProvider value={runDelta.footers}>
      {/* The ONE conversation view every Brain surface draws: the transcript, the live activity row, the streaming
          text, and each turn's executions in one collapsed group above its reply (`showExecutionSteps`). */}
      <BrainConversationView
        conv={conv}
        showExecutionSteps={showExecutionSteps}
        assistantName="BuilderForce"
        labels={labels}
        noticeDismissLabel={makeT(init.labels)('app.dismiss', 'Dismiss')}
        isOwnMessage={isOwnMessage}
        modelIdentity={modelIdentity}
        onAnswerQuestion={onAnswerQuestion}
        onReplayMessage={onReplayMessage}
        onRunCommand={onRunCommand}
        onRateMessage={conv.rateMessage}
        ratings={conv.ratings}
        revealMessage={revealMessage}
        conversationKey={chatId}
        prefetch={prefetch}
        renderAfterMessage={renderRunDeltaAfter}
        renderMessage={renderMessage}
        fences={fences}
        // A webview cannot download: the preview's Download goes through the host.
        onDownloadAttachment={downloadAttachment}
      />
      </RunDeltaFootersProvider>
      {runDelta.panel}
    </VsCodeTranslationProvider>
  );
}

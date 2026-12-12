import React, { useCallback, useMemo } from 'react';
import {
  DEFAULT_MODEL_IDENTITY,
  displayModelName,
  parseSubagentOrigin,
  servedModelLabel,
  type BrainMessage,
  type BrainTraceEvent,
  type ModelIdentityContext,
  type BrainRunActivity,
} from '@seanhogg/builderforce-brain-embedded';
import { Markdown } from './Markdown';
import type { FenceRenderers } from './diagrams/fenceTypes';
import { TranslatableText } from './translation';
import { buildSettledTimeline, strandedReplyKey, streamingNode } from './timelineModel';
import { pendingUserNode } from './timelineNodes';
import { LiveActivity } from './LiveActivity';
import { ModelMoveStep } from './ModelMoveStep';
import { DEFAULT_TIMELINE_LABELS, type BrainTimelineLabels } from './timeline/labels';
import type { MessageRating } from './timeline/MessageActions';
import type { AttachmentDownload } from './attachments/types';
import { useTranscriptScroll } from './timeline/useTranscriptScroll';
import { TIMELINE_PAGE_SIZE, useRenderWindow } from './timeline/useRenderWindow';
import { AssistantRow, UserRow } from './timeline/MessageRows';
import { CompactedRow, MemoryAnswerRow, type TimelinePrefetch } from './timeline/MemoryRows';
import { ActivityRow, ErrorRow, StreamingRow } from './timeline/StepRows';
import { groupToolNodes } from './timeline/toolGroups';
import { ToolGroupRow } from './timeline/ToolGroupRow';
import { withoutExecutionNodes } from './timeline/executionNodes';

// The public surface stays HERE: the labels and the rating type live beside the row
// components that use them (`./timeline/*`), and are re-exported unchanged.
export { DEFAULT_TIMELINE_LABELS };
export type { BrainTimelineLabels, MessageRating, TimelinePrefetch };

export { TIMELINE_PAGE_SIZE };

export interface BrainTimelineProps {
  messages: BrainMessage[];
  trace: BrainTraceEvent[];
  streamingText: string;
  isRunning: boolean;
  /**
   * What the run is doing RIGHT NOW, from the run store's snapshot. Drives the
   * animated in-flight row. Omitted ⇒ the row still animates off `isRunning`
   * alone, it just cannot name the step — so an older host degrades rather than
   * regressing to the static line this replaced.
   */
  activity?: BrainRunActivity | null;
  /**
   * The turn the person just sent, until its row is saved (`UseBrainConversation.pendingTurn?.text`): drawn as a
   * trailing user row exactly like a saved one, with no actions, and gone the instant the saved row lands - so a
   * message shows at once and is never doubled. A STRING on purpose: the transcript is memoized, and a fresh object
   * per render would defeat it.
   */
  pendingUserText?: string;
  /**
   * The model doing the run's work (`UseBrainConversation.servedBy`), named on the live row from the moment its route
   * is known. Omitted before that - the row never guesses. Strings, for the same reason as `pendingUserText`.
   */
  liveModel?: string;
  /** The account literal the route reported for {@link liveModel} (`own` names the model even where a plan masks upstream ids). */
  liveAccount?: string;
  loading?: boolean;
  labels?: Partial<BrainTimelineLabels>;
  /** Who is reading — decides whether a reply's provenance chip may name the upstream
   *  model or shows the routing product instead. Omitted ⇒ masked (fail closed). */
  modelIdentity?: ModelIdentityContext;
  /** Override the assistant display name (defaults to labels.assistant). */
  assistantName?: string;
  /** Replaces the built-in empty state entirely. */
  emptyState?: React.ReactNode;
  /** Render a message's text. Defaults to the shared <Markdown>. The web app
   *  passes its richer ChatMessageBubble here so no feature is lost. Returning `undefined`
   *  leaves THAT message to the default renderer (a host that draws only its own kinds of row). */
  renderMessage?: (msg: BrainMessage, ctx: { role: 'user' | 'assistant'; text: string; /** True only for a message someone ELSE wrote — the only text worth translating. */ translate: boolean }) => React.ReactNode;
  /**
   * Whether the viewer wrote this message. A message is offered for translation only when the
   * host affirms someone else wrote it (`false`); unknown (`undefined`) is treated as the
   * reader's own, so their own words are never run through a translator.
   */
  isOwnMessage?: (msg: BrainMessage) => boolean | undefined;
  /** Render the live streaming assistant bubble. Defaults to <Markdown>. */
  renderStreaming?: (text: string) => React.ReactNode;
  /** Host-specific EXTRAS on an assistant message (feedback, export, suggestions).
   *  Copy and "send again" are built in — see {@link MessageActions} — so a host never
   *  re-implements them. */
  renderAssistantActions?: (msg: BrainMessage) => React.ReactNode;
  /**
   * A host block under an assistant reply, after its footer line (the run delta card of the run the
   * reply ended). Pass a STABLE function: the rows are memoized on it, so a host whose blocks change
   * renders a component here that reads its own state, not a new callback per change.
   */
  renderAfterMessage?: (msg: BrainMessage) => React.ReactNode;
  /** Re-send a message's text as the next turn. When omitted the "send again" action
   *  hides itself, so a read-only transcript offers only copy. */
  onReplayMessage?: (msg: BrainMessage, role: 'user' | 'assistant') => void;
  /**
   * Run a composer command line again (`useComposerCommands().run`). A typed command's "send again" goes through this —
   * the re-run is recorded as a command — and never through `onReplayMessage`, which would send the line to the model.
   */
  onRunCommand?: (line: string) => void;
  /**
   * Rate an assistant reply. Wiring it renders the thumbs; omitting it hides them,
   * so a read-only transcript (or a surface with no signed-in rater) offers none.
   * The host is responsible for filing the rating against the model that served the
   * turn — see `llm_action_ratings` / `POST /api/llm/ratings`.
   */
  onRateMessage?: (msg: BrainMessage, rating: MessageRating) => void;
  /** The rating THIS viewer has already given, keyed by message id. */
  ratings?: Record<number, 1 | -1>;
  onInternalLink?: (href: string) => void;
  /** Rich fenced blocks (`DIAGRAM_FENCES` from `/diagrams`) drawn inline in replies. Pass a stable object. */
  fences?: FenceRenderers;
  onApplyCode?: (code: string) => void;
  onCreateFile?: (path: string, content: string) => void;
  /** Post the user's answer to an agent's `ask_user` question as their next turn.
   *  When set, an assistant message carrying an ask-user block renders a clickable
   *  <QuestionCard>; without it the block degrades to plain text. */
  onAnswerQuestion?: (answer: string) => void;
  /** Auto-scroll to the newest node while near the bottom (default true). */
  autoScroll?: boolean;
  /**
   * The person's "Show execution steps" choice (default true, `useExecutionStepsPreference`). When true each turn's
   * executions (thinking, tool calls, retries, memory steps) sit in ONE collapsed group above its reply; when false that
   * group is not drawn at all. Diagnostics carry the steps either way.
   */
  showExecutionSteps?: boolean;
  /**
   * A PreFetch answer's copy and chips (brain-ui `PrefetchAnswerChips`): the host's label
   * lookup for action names, and the handler that runs a chip's command. Omitted ⇒ the
   * answer row still names its action in English and offers no chips. Pass a stable object.
   */
  prefetch?: TimelinePrefetch;
  /**
   * Scroll this transcript message into view and highlight it. The nonce lets a host
   * ask again for the same id (clicking the same speech bubble twice) without the
   * jump no-op'ing. Absent or null ⇒ no jump, no highlight.
   */
  revealMessage?: { id: number; nonce: number } | null;
  /**
   * Which conversation this is (its chat id). The render window belongs to ONE
   * conversation: another one opens on its newest page. Omitted ⇒ the first node's key
   * stands in, which a host whose message list is a moving tail should not rely on.
   */
  conversationKey?: string | number | null;
  /**
   * Saves the original of a picture or file a turn carried, from its preview. A host that
   * cannot download in place (a VS Code webview) routes it through itself; omitted ⇒ the
   * browser's download (`browserDownload`).
   */
  onDownloadAttachment?: AttachmentDownload;
}

/**
 * The unified Brain chat transcript: a vertical lineage of gutter dots (joined by
 * a connecting line) where each step is one node — a user turn (with image
 * bubbles), a "thinking" marker, an assistant reply, a collapsible tool call with
 * Input/Output, or an error. Presentational and theme-driven (CSS variables), so
 * it renders identically in the web app and a VS Code webview.
 */
function BrainTimelineInner({
  messages,
  trace,
  streamingText,
  isRunning,
  activity,
  pendingUserText,
  liveModel,
  liveAccount,
  loading,
  labels: labelOverrides,
  modelIdentity = DEFAULT_MODEL_IDENTITY,
  assistantName,
  emptyState,
  renderMessage,
  isOwnMessage,
  renderStreaming,
  renderAssistantActions,
  renderAfterMessage,
  onReplayMessage,
  onRunCommand,
  onRateMessage,
  ratings,
  onInternalLink,
  fences,
  onApplyCode,
  onCreateFile,
  onAnswerQuestion,
  autoScroll = true,
  showExecutionSteps = true,
  revealMessage = null,
  conversationKey,
  prefetch,
  onDownloadAttachment,
}: BrainTimelineProps) {
  // Stable across renders so the memoized <Markdown> children below keep their
  // identity and don't re-parse when only streaming text ticks over.
  const labels = useMemo(() => ({ ...DEFAULT_TIMELINE_LABELS, ...labelOverrides }), [labelOverrides]);
  const assistant = assistantName ?? labels.assistant;
  // The settled nodes (the expensive map + sort) depend only on the durable messages
  // and trace, so they're memoized apart from the streaming text — which ticks on every
  // token and would otherwise re-map + re-sort the whole conversation each time.
  const settled = useMemo(() => buildSettledTimeline(messages, trace), [messages, trace]);
  // "Show execution steps" off: the turns' execution group is not drawn at all (the steps stay in the trace and in diagnostics).
  const shown = useMemo(() => (showExecutionSteps ? settled : withoutExecutionNodes(settled)), [settled, showExecutionSteps]);
  const nodes = useMemo(() => {
    const streaming = streamingNode(streamingText, isRunning);
    return streaming ? [...shown, streaming] : shown;
  }, [shown, streamingText, isRunning]);
  // The one reply (if any) whose text is stranded inside its own `<think>` block
  // because the run ENDED there. Derived over the whole node list — it is a fact about
  // the turn's position, not its content — so the assistant branch below can render
  // that turn as a readable reply instead of a muted line the reader cannot see.
  const stranded = useMemo(() => strandedReplyKey(nodes, isRunning), [nodes, isRunning]);

  const { scrollRef, contentRef, onScroll } = useTranscriptScroll(autoScroll, revealMessage, conversationKey);

  // Stable, so the memoized rows below are not re-rendered on every streamed token.
  const renderMsg = useCallback((msg: BrainMessage, role: 'user' | 'assistant', text: string) => {
    const custom = renderMessage?.(msg, { role, text, translate: role === 'user' && isOwnMessage?.(msg) === false });
    if (custom !== undefined) return custom;
    return (
      <TranslatableText
        text={text}
        contentId={`msg:${msg.id}`}
        // Replies are written in the reader's language, and so are the reader's own words; only what another person typed may need translating.
        enabled={role === 'user' && isOwnMessage?.(msg) === false}
        render={(shown) => (
          <Markdown
            content={shown}
            onInternalLink={onInternalLink}
            onApplyCode={role === 'assistant' ? onApplyCode : undefined}
            onCreateFile={role === 'assistant' ? onCreateFile : undefined}
            labels={labels}
            fences={fences}
          />
        )}
      />
    );
  }, [renderMessage, isOwnMessage, onInternalLink, onApplyCode, onCreateFile, labels, fences]);

  // The render window (`useRenderWindow`): the newest page, older and newer pages on
  // request, a page around a revealed message — never the whole chat at once.
  const revealIndex = useMemo(
    () => (revealMessage ? nodes.findIndex((n) => (n.kind === 'user' || n.kind === 'assistant') && n.message.id === revealMessage.id) : -1),
    [nodes, revealMessage],
  );
  const { visible, earlier, newer, atLatest, latest } = useRenderWindow(
    nodes,
    conversationKey ?? nodes[0]?.key ?? null,
    revealMessage && revealIndex >= 0 ? { index: revealIndex, nonce: revealMessage.nonce } : null,
    scrollRef,
  );

  const isEmpty = nodes.length === 0 && !loading && !pendingUserText;
  // The sent-but-unsaved turn, as the user node it is about to become (keyed by its text alone).
  const pendingNode = useMemo(() => (pendingUserText ? pendingUserNode(pendingUserText) : null), [pendingUserText]);
  // The live row's model: named like the reply chip names it (a `local/` model by its catalogue name, any other through the
  // viewer's identity rule), and only once the run's route has named one.
  const live = useMemo(() => {
    if (!liveModel) return {};
    const served = servedModelLabel(liveModel);
    const name = served.name ?? displayModelName(liveModel, modelIdentity, { account: liveAccount === 'own' ? 'own' : undefined });
    return { model: name, modelTitle: liveModel };
  }, [liveModel, liveAccount, modelIdentity]);
  // Once a sub-agent has spoken, the chat's own agent is named as their OWNER, so the
  // transcript reads as Owner and Agent (name), never as one voice. Over the MESSAGES:
  // a trace event or a streamed token cannot change it.
  const hasSubagents = useMemo(
    () => messages.some((m) => m.role === 'assistant' && parseSubagentOrigin(m) !== null),
    [messages],
  );
  const focusedId = revealMessage?.id ?? null;
  const focusClass = (messageId: number) => (focusedId === messageId ? ' bf-tl__item--focus' : '');

  return (
    <div className="bf-tl-scroll" ref={scrollRef} onScroll={onScroll}>
      {loading && <div className="bf-tl-status">{labels.loading}</div>}
      {isEmpty &&
        (emptyState ?? <div className="bf-tl-empty">{labels.empty}</div>)}
      {earlier && (
        <button type="button" className="bf-tl-earlier" onClick={earlier.show}>
          {labels.showEarlier.replace('{count}', String(earlier.count))}
        </button>
      )}
      <ol className="bf-tl" ref={contentRef}>
        {groupToolNodes(visible).map((node) => {
          switch (node.kind) {
            case 'user':
              return (
                <UserRow
                  key={node.key}
                  node={node}
                  labels={labels}
                  focusClass={focusClass(node.message.id)}
                  renderMsg={renderMsg}
                  onReplay={onReplayMessage}
                  onRunCommand={onRunCommand}
                  onDownloadAttachment={onDownloadAttachment}
                />
              );
            case 'assistant':
              return (
                <AssistantRow
                  key={node.key}
                  node={node}
                  labels={labels}
                  focusClass={focusClass(node.message.id)}
                  renderMsg={renderMsg}
                  assistant={assistant}
                  stranded={stranded}
                  hasSubagents={hasSubagents}
                  modelIdentity={modelIdentity}
                  onAnswerQuestion={onAnswerQuestion}
                  onReplay={onReplayMessage}
                  onRate={onRateMessage}
                  rating={ratings?.[node.message.id]}
                  renderAssistantActions={renderAssistantActions}
                  renderAfterMessage={renderAfterMessage}
                />
              );
            // Thinking, tool calls, retries and the recall / learn / reconcile steps are the group's (`groupToolNodes`).
            case 'toolGroup':
              return <ToolGroupRow key={node.key} group={node} labels={labels} />;
            case 'error':
              return <ErrorRow key={node.key} node={node} labels={labels} />;
            case 'memoryAnswer':
              return <MemoryAnswerRow key={node.key} node={node} labels={labels} {...(prefetch ? { prefetch } : {})} />;
            case 'activity':
              return <ActivityRow key={node.key} node={node} labels={labels} />;
            case 'modelMove':
              return <ModelMoveStep key={node.key} move={node.move} labels={labels} />;
            case 'compacted':
              return <CompactedRow key={node.key} node={node} labels={labels} />;
            default:
              return (
                <StreamingRow
                  key={node.key}
                  node={node}
                  labels={labels}
                  assistant={assistant}
                  renderStreaming={renderStreaming}
                  onInternalLink={onInternalLink}
                  fences={fences}
                />
              );
          }
        })}
        {pendingNode && (
          <UserRow key={pendingNode.key} node={pendingNode} labels={labels} focusClass="" renderMsg={renderMsg} pending />
        )}
        {/* The in-flight step. Shown whenever the run is live — INCLUDING while text
            is streaming, because a streaming turn still has a phase (and the next
            tool call after it is exactly the stretch that used to look like a hang).
            Suppressed only for `writing`, where the arriving text is itself the
            indicator and a second one would just compete with it. */}
        {isRunning && !(streamingText.trim() && activity?.phase === 'writing') && (
          <LiveActivity activity={activity} isRunning={isRunning} labels={labels.live} {...live} />
        )}
      </ol>
      {newer && (
        <div className="bf-tl-newer">
          <button type="button" className="bf-tl-earlier" onClick={newer.show}>
            {labels.showNewer.replace('{count}', String(newer.count))}
          </button>
          <button type="button" className="bf-tl-earlier" onClick={newer.latest}>
            {labels.jumpToLatest}
          </button>
        </div>
      )}
      {!atLatest && (
        <button
          type="button"
          className="bf-tl-jump"
          onClick={latest}
          aria-label={labels.scrollToLatest}
          title={labels.scrollToLatest}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none">
            <path d="M3 6l5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

/**
 * Memoized so an unrelated re-render of the host (e.g. every keystroke in the
 * composer, which lives in the same component tree) does not re-render the whole
 * transcript and re-parse every message's markdown. Callers must pass referentially
 * stable props (memoize `labels` and any `on*` callbacks) for this to take effect.
 */
export const BrainTimeline = React.memo(BrainTimelineInner);

import type { BrainRunActivity, UseBrainConversation } from '@seanhogg/builderforce-brain-embedded';
import { BrainTimeline, type BrainTimelineProps } from './BrainTimeline';

/**
 * What the view reads off a conversation (`useBrainConversation`, keyed by a chat id or a canvas session key): the
 * durable messages, the live trace, the streaming reply, the in-flight step and the turn just sent.
 */
export type BrainConversationSource = Pick<
  UseBrainConversation,
  'messages' | 'trace' | 'streamingText' | 'sending' | 'activity' | 'pendingTurn' | 'servedBy' | 'loadingMessages'
> & Partial<Pick<UseBrainConversation, 'ratingNotice' | 'clearRatingNotice'>>;

export interface BrainConversationViewProps extends Omit<
  BrainTimelineProps,
  'messages' | 'trace' | 'streamingText' | 'isRunning' | 'activity' | 'pendingUserText' | 'liveModel' | 'liveAccount' | 'loading' | 'showExecutionSteps'
> {
  conv: BrainConversationSource;
  /**
   * The person's "Show execution steps" choice (`useExecutionStepsPreference`). Required: no surface assumes it. ON puts each
   * turn's executions in ONE collapsed group above its reply; OFF draws no group (diagnostics carry the steps either way).
   */
  showExecutionSteps: boolean;
  /** A run that is not only this browser's (a collaborator's turn on a shared board) overrides `conv.sending`. */
  running?: boolean;
  /** The in-flight step, when the surface reads it from somewhere richer than the conversation; `undefined` = `conv.activity`. */
  activity?: BrainRunActivity | null;
  /** The dismiss button's accessible name for the rating-failure notice (the surface's localized "Dismiss"). */
  noticeDismissLabel?: string;
}

/**
 * THE conversation view (PRD 51 "One view"): the timeline, the live activity row and the streaming reply, drawn from a
 * conversation. The VS Code webview, the web Brain chat and the Canvas dock all render exactly this, so a turn reads the
 * same wherever it is read: its executions (thinking, tool calls, `run.retry`, recall / learn) in one collapsed group above
 * the reply, and only when the person wants them. A surface passes its own render hooks (`renderMessage`, labels, links);
 * it never keeps a second copy of the view.
 */
export function BrainConversationView({ conv, showExecutionSteps, running, activity, noticeDismissLabel, ...timeline }: BrainConversationViewProps) {
  const isRunning = running ?? conv.sending;
  return (
    <>
    <BrainTimeline
      {...timeline}
      messages={conv.messages}
      trace={conv.trace}
      // The streaming reply shows only while the run is live: a settled conversation holds no half-written bubble.
      streamingText={isRunning ? conv.streamingText : ''}
      isRunning={isRunning}
      activity={activity === undefined ? conv.activity : activity}
      // Sent, not saved yet: the turn shows now, and a draft chat shows the thread rather than its empty state.
      pendingUserText={conv.pendingTurn?.text}
      // The model doing the work, once its route is known.
      liveModel={conv.servedBy?.model}
      liveAccount={conv.servedBy?.account}
      loading={conv.loadingMessages}
      showExecutionSteps={showExecutionSteps}
    />
    {/* A thumb that could not be saved: a passive notice beside the thread, never the run's error banner (which it must not hide). */}
    {conv.ratingNotice ? (
      <div
        role="status"
        style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap', fontSize: 12, padding: '6px 12px', color: 'var(--text-muted, inherit)', overflowWrap: 'anywhere' }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>{conv.ratingNotice}</span>
        {conv.clearRatingNotice && (
          <button
            type="button"
            onClick={conv.clearRatingNotice}
            aria-label={noticeDismissLabel ?? '×'}
            title={noticeDismissLabel}
            style={{ flex: '0 0 auto', background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 2, lineHeight: 1 }}
          >
            {'×'}
          </button>
        )}
      </div>
    ) : null}
    </>
  );
}

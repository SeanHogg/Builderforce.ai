import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { CreationNodeData } from '../types';
import styles from '../styles/brain.module.css';
import bodiesStyles from '../styles/bodies.module.css';
import nodeStyles from '../styles/node.module.css';
import { useLiveActivityLabels } from '@/i18n/useLiveActivityLabels';
import { CanvasRunActivity } from '../CanvasRunActivity';
import type { BrainSurfaceBodyProps } from '../BrainSurface';
import { BrainErrorBanner } from '@/components/brain/BrainErrorBanner';
import { useBrainSurface } from '../brainSurfaceContext';
import type { CreationBodyProps } from './types';
import { BrainMark } from '@seanhogg/builderforce-brain-ui';

type CanvasChatMessage = { role: string; content: string; createdAt?: string };

function canvasChatMessages(data: CreationNodeData): CanvasChatMessage[] {
  if (!Array.isArray(data.messages)) return [];
  return data.messages.flatMap((value) => {
    if (!value || typeof value !== 'object') return [];
    const message = value as Record<string, unknown>;
    if (typeof message.content !== 'string' || !message.content.trim()) return [];
    return [{
      role: typeof message.role === 'string' ? message.role : 'assistant',
      content: message.content,
      ...(typeof message.createdAt === 'string' ? { createdAt: message.createdAt } : {}),
    }];
  });
}

/**
 * The Brain Object — Brain's mark, or a preview of the conversation with the way into it.
 *
 * The conversation is never drawn in here: it lives in the dock, so there is exactly ONE
 * Brain transcript on the canvas.
 *
 * While the dock is open the Object is Brain's MARK. A card repeating the latest exchange
 * beside a full-height dock showing that same exchange is two frames of reference for one
 * Brain, so the Object keeps Brain's place in the graph (its edges are what scope a
 * prompt), shows that it is working, and sends every reading to the dock.
 *
 * While the dock is closed the Object previews the latest exchange and opens the dock.
 *
 * It reads the surface from context HERE rather than in CreationNode, so a change of the
 * surface re-renders this card alone rather than every Object on the canvas.
 */
export function BrainObjectBody({ id: nodeId, data }: CreationBodyProps) {
  const surface = useBrainSurface();

  if (surface?.open) {
    return <BrainMarkerBody data={data} onOpen={() => surface.onOpen(nodeId)} />;
  }

  return <BrainAnchorBody
    data={data}
    // Replies that landed while this conversation was not on screen. The
    // launcher pill wears the same number from the same count — published on the
    // surface context (`useBrainUnreadReplies`) rather than counted twice, because two
    // answers to "did anything arrive" drift the first time either changes.
    unread={surface?.unreadReplies ?? 0}
    runKey={surface?.runKey}
    onOpen={surface?.canOpen ? () => surface.onOpen(nodeId) : undefined}
    refusal={surface?.refusal ?? null}
  />;
}

/** Whether the turn mirrored onto this Object is in flight, and since when. */
function brainNodeRun(data: CreationNodeData) {
  return {
    running: data.brainRunning === true,
    startedAt: typeof data.brainRunStartedAt === 'number' ? data.brainRunStartedAt : null,
  };
}

/**
 * The mark: Brain reduced to a single object on the board while the conversation
 * lives in the edge dock.
 *
 * It carries the SAME brain mark as the dock header, so the mark on the board and the panel
 * it opens are visibly one Brain rather than two things that both say "Brain". It
 * animates from the same activity state every other surface narrates from, so a
 * working Brain is legible on the board without repeating the dock's words next to
 * it — the phase is the accessible name and the tooltip, not a second strip of copy.
 *
 * The mark is deliberately NOT marked `nodrag`: collapsed, it is the whole Object, so
 * refusing a drag on it would mean the Brain Object could no longer be moved at all.
 */
function BrainMarkerBody({ data, onOpen }: { data: CreationNodeData; onOpen: () => void }) {
  const t = useTranslations('creationCanvas.node');
  const { running } = brainNodeRun(data);
  // The step itself is narrated by the shared live row wherever the conversation is
  // read; the mark only says THAT Brain is working, in the shared row's own word.
  const { thinking } = useLiveActivityLabels();
  const label = running ? t('brainMarkerBusy', { phase: thinking }) : t('openBrainChat');

  return <button
    type="button"
    className={nodeStyles.brainMarker}
    data-state={running ? 'running' : 'idle'}
    aria-label={label}
    title={label}
    onClick={onOpen}
  >
    <BrainMark running={running} size={26} />
  </button>;
}

/**
 * The anchor: Brain's place in the graph (its connections are what scope a prompt)
 * plus the latest exchange — the reading shown while the dock is closed, with the
 * button that opens it.
 *
 * It narrates a running turn with the SAME signal as the dock — a Brain that is
 * clearly working on the board, not a card frozen on a stale reply — and keeps the
 * newest exchange scrolled into view, since the anchor is short and the reply that
 * just landed is the only one worth reading.
 */
function BrainAnchorBody({ data, runKey, unread = 0, onOpen, refusal = null }: { data: CreationNodeData; runKey?: string; unread?: number; onOpen?: () => void; refusal?: BrainSurfaceBodyProps['refusal'] }) {
  const t = useTranslations('creationCanvas.node');
  const tCanvas = useTranslations('creationCanvas');
  const messages = canvasChatMessages(data);
  const lastUser = [...messages].reverse().find((message) => message.role === 'user');
  const lastAssistant = [...messages].reverse().find((message) => message.role !== 'user');
  const reply = lastAssistant?.content || (typeof data.aiResponse === 'string' ? data.aiResponse : '');
  const run = brainNodeRun(data);
  // The live phase is narrated ONCE, by the bar below — a turn with no reply yet
  // shows the invitation rather than repeating "Churning…" twice in one card.
  const brainText = reply || t('brainAnchorReplyFallback');

  const exchangeRef = useRef<HTMLDivElement>(null);
  const latestRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const scroller = exchangeRef.current;
    const latest = latestRef.current;
    if (!scroller || !latest) return;
    const top = latest.offsetTop - scroller.offsetTop;
    // Scroll WITHIN the anchor only — scrollIntoView would drag the board viewport.
    scroller.scrollTop = Math.max(0, Math.min(top, scroller.scrollHeight - scroller.clientHeight));
  }, [brainText, lastUser?.content]);

  return <div className={styles.brainAnchorBody}>
    <div className={`${styles.brainAnchorExchange} nowheel`} ref={exchangeRef}>
      <span><small>{t('brainAnchorYou')}</small><p>{lastUser?.content || data.subtitle || t('brainAnchorPromptFallback')}</p></span>
      <span ref={latestRef}><small>{t('brainAnchorBrain')}</small><p>{brainText}</p></span>
    </div>
    {/* The refusal that ended the last turn, with its remedies — the same banner every
        placement shows, because here the Object is the only reading of the conversation. */}
    {refusal && <div className="nodrag nowheel" onClick={(event) => event.stopPropagation()}>
      <BrainErrorBanner error={refusal.error} action={refusal.action} onDismiss={refusal.onDismiss} onRetry={refusal.onRetry} composerId={refusal.composerId} />
    </div>}
    <CanvasRunActivity runKey={runKey} running={run.running} startedAt={run.startedAt} variant="inline" />
    {/* The way in NAMES what is waiting when something is. "Open Brain chat" beside a
        badge would be the control naming itself twice, so the count replaces the word —
        exactly as the docked launcher pill does it, from the same string. */}
    {onOpen && <div className={`${bodiesStyles.nodeActionBar} nodrag nowheel`}><button type="button" data-unread={unread > 0 ? 'true' : 'false'} onClick={(event) => { event.stopPropagation(); onOpen(); }}>{unread > 0 ? tCanvas('brainLauncher.unread', { count: unread }) : t('openBrainChat')}</button></div>}
  </div>;
}

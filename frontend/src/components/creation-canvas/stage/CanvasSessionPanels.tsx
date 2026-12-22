import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { useSessionPanelsSlice, useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import styles from '../styles/stage.module.css';

const MESSAGE_STYLE: CSSProperties = { padding: '9px 10px', borderBottom: '1px solid var(--border-subtle)' };
const AUTHOR_STYLE: CSSProperties = { textTransform: 'capitalize' };
const BODY_STYLE: CSSProperties = { margin: '4px 0', whiteSpace: 'pre-wrap' };

/*
 * No diagnostics control lives here. The canvas has ONE: "Copy diagnostics" in the Brain
 * panel's ••• menu (`BrainSurfaceMenu`). This panel's "Copy Session chat diagnostics" and the
 * session bar's "Canvas diagnostics" popover were second and third doors onto that same report,
 * which read as three different diagnostics; both are gone.
 */

/** The session's whole conversation as a plain record, beside the board. */
export function CanvasConversationPanel() {
  const t = useTranslations('creationCanvas');
  const fmt = useFormat();
  const { conversationOpen: open, setConversationOpen: setOpen } = useSessionPanelsSlice();
  const { timeline } = useSessionTimelineSlice();
  if (!open) return null;
  return <aside className={styles.historyPanel} aria-label={t('sessionConversation')}><header><div><strong>{t('sessionConversation')}</strong><small>{t('sessionConversationHint')}</small></div><span className={styles.panelHeaderActions}><button onClick={() => setOpen(false)} aria-label={t('closeConversation')}>×</button></span></header><div>{timeline.length ? timeline.map((message) => <article key={message.clientMessageId} style={MESSAGE_STYLE}><strong style={AUTHOR_STYLE}>{message.metadata?.authoredBy?.name || (message.messageRole === 'assistant' ? 'Brain' : message.messageRole)}</strong><p style={BODY_STYLE}>{message.body}</p><small>{fmt.dateTime(message.createdAt)}</small></article>) : <p>{t('brainEmpty')}</p>}</div></aside>;
}

// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { useReadAloud } from '@/hooks/useReadAloud';
import { canvasNodeWorstSeverity } from '@/lib/canvasNodeAffordances';
import { canvasProseText } from '@/lib/canvasProse';
import { CanvasExportActions, canvasExportActionsFor } from '../CanvasExportActions';
import type { CreationFlowNode } from '../CreationNode';
import type { CardHandlers } from '../creationNodeProps';
import { KEEP_PENDING_REMOVAL_PATCH, PendingRemovalNotice } from '../PendingRemovalNotice';
import { canvasObjectMessages, DENSITY_ICON } from './objectAffordances';
import styles from './CanvasObjectTools.module.css';

/**
 * THE TOOLS OF AN OBJECT THAT IS OPEN AS ITS SURFACE (a calendar, a website, a document) and so draws no card: what is wrong with
 * it, its details, taking it away and hearing it for everyone; what comes after it and showing less of it (`onFold`) for a person
 * who can edit. A question waiting on the object stands above them. Each tool is there exactly when the board handed its callback.
 */
export function CanvasObjectTools({ node: { id, data }, handlers, onFold }: { node: CreationFlowNode; handlers: CardHandlers; onFold?: (() => void) | undefined }) {
  const t = useTranslations('creationCanvas.node');
  const tExport = useTranslations('creationCanvas.export');
  const box = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const reading = useReadAloud(canvasProseText(data));
  const { onOpenPanel, onOpenDetails, onExport, onInsertFrom, onEditData, onDeleteNode } = handlers;
  const title = data.title;
  const messages = canvasObjectMessages(data);
  const worst = canvasNodeWorstSeverity(messages);
  const exports = onExport !== undefined && canvasExportActionsFor(data).length > 0;
  /** Opens something beside the tool that was pressed. */
  const beside = (tool: string, open: (rect: DOMRect) => void) => () => {
    const rect = box.current?.querySelector(`[data-iconbar-item="${tool}"]`)?.getBoundingClientRect();
    if (rect) open(rect);
  };
  const named = (name: string) => ({ 'data-testid': `canvas-node-${name}-${id}` });

  const items: IconBarItem[] = [
    ...(worst && onOpenPanel ? [{ id: 'messages', label: t('messageCount', { count: messages.length }), icon: 'message', data: named('messages'),
      badge: <span className={styles.count} data-severity={worst} aria-hidden>{messages.length}</span>, run: beside('messages', (rect) => onOpenPanel(id, 'messages', rect)) }] : []),
    ...(onOpenDetails ? [{ id: 'details', label: t('moreOptions', { title }), icon: 'more-horizontal', data: named('more'), run: () => onOpenDetails(id) }] : []),
    ...(exports ? [{ id: 'export', label: tExport('group'), icon: 'download', expands: true, data: named('export'), run: () => setExporting(!exporting) }] : []),
    ...(reading ? [{ id: 'read', label: reading.label, onLabel: reading.onLabel, icon: reading.speaking ? 'pause' : 'volume', pressed: reading.speaking, data: named('read'), run: reading.toggle }] : []),
    ...(onInsertFrom ? [{ id: 'insert', label: t('insertAfter', { title }), icon: 'plus', data: named('insert'), run: beside('insert', (rect) => onInsertFrom(id, rect)) }] : []),
    ...(onFold ? [{ id: 'density', label: t('toPreview'), icon: DENSITY_ICON.expanded, data: named('density'), run: onFold }] : []),
  ];

  return <div ref={box} className={styles.tools} data-testid={`canvas-object-tools-${id}`}>
    <PendingRemovalNotice id={id} data={data} {...(onDeleteNode && onEditData ? { onAccept: onDeleteNode, onKeep: (nodeId: string) => onEditData(nodeId, KEEP_PENDING_REMOVAL_PATCH) } : {})} />
    {items.length > 0 && <IconBar mode="actions" label={t('toolsOf', { title })} value={exporting ? 'export' : null} items={items} />}
    {exports && exporting && <CanvasExportActions data={data} onExport={(action) => { setExporting(false); onExport(id, action); }} />}
  </div>;
}

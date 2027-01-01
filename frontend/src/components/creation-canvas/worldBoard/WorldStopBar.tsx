// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { IconBar } from '@builderforce/design-system/react';
import { useCanvasFocusSlice } from '../canvasBoardSlices';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import { useSessionActionItems } from '../chrome/useSessionActionItems';
import look from './worldBarLook.module.css';

/**
 * A RUNNING RECORDING OR STANDUP CAN ALWAYS BE ENDED. Where the World's bar is put away (the pen, a presentation, a panel that takes
 * its room), this keeps the Stop of what is running in sight, over whatever took the room. Nothing running, nothing drawn.
 * `barDrawn`: the bar is there, and this shows only where the stylesheet hides it behind a panel.
 */
export function WorldStopBar({ barDrawn }: { barDrawn: boolean }) {
  const t = useTranslations('creationCanvas');
  const { stopTalktrack, talktrackOpen } = useCanvasFocusSlice();
  const { standup } = useCanvasHandlers();
  const sessionItems = useSessionActionItems();
  const items = [
    // An open recorder has its own Stop.
    ...(stopTalktrack && !talktrackOpen ? [{ id: 'talktrack', label: t('talktrack.stop'), icon: 'stop', tone: 'danger' as const, run: stopTalktrack }] : []),
    ...(standup?.active ? sessionItems(['standup']) : []),
  ];
  if (items.length === 0) return null;
  return createPortal(<div className={`${look.stop} ${barDrawn ? look.covered : ''}`} data-testid="world-stop-bar">
    <IconBar mode="actions" label={t('worldBar.running')} value={null} items={items.map((item) => ({ ...item, shown: true }))} />
  </div>, document.body);
}

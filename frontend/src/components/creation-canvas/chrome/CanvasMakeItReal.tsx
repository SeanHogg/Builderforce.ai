import { memo } from 'react';
import { useTranslations } from 'next-intl';
import { DisclosureIcon, ProveIdeaIcon } from '@/components/canvas/CanvasCommands';
import { CanvasAppPanel } from '@/components/apps/CanvasAppPanel';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import type { CanvasSessionActionId } from '@/lib/canvasSessionActions';
import { CanvasMenuSheet } from '../CanvasMenuSheet';
import { CanvasSessionActions, type CanvasSessionActionHandler } from '../CanvasSessionActions';
import { useCanvasSessionFacts } from './canvasSessionContext';
import styles from '../styles/commandBar.module.css';

export interface CanvasMakeItRealProps {
  open: boolean;
  /** Opens or closes this menu, closing the board menu and the invite sheet. */
  onToggle: () => void;
  onClose: () => void;
  surface: CanvasSurfaceId;
  collapsed: boolean;
  handlers: Record<CanvasSessionActionId, CanvasSessionActionHandler>;
  /** Download the whole session — the door that needs no server at all. */
  onExport: () => void;
}

/** Additional handoff actions available from the header tools. */
export const CanvasMakeItReal = memo(function CanvasMakeItReal({ open, onToggle, onClose, surface, collapsed, handlers, onExport }: CanvasMakeItRealProps) {
  const t = useTranslations('creationCanvas');
  const { sessionId, persistence } = useCanvasSessionFacts();
  return (
      <div className={styles.handoffGroup} data-testid="canvas-handoff">
          <button
            type="button"
            className={styles.sessionActionLabelled}
            data-testid="canvas-make-it-real"
            aria-expanded={open}
            aria-haspopup="menu"
            title={t('proveThisIdeaTitle')}
            onClick={onToggle}
          ><ProveIdeaIcon /><span>{t('proveThisIdea')}</span><i aria-hidden><DisclosureIcon /></i></button>
          {open && <CanvasMenuSheet title={t('proveThisIdea')} testId="canvas-make-it-real-menu" role="menu" onClose={onClose}>
            <CanvasSessionActions variant="doors" surface={surface} collapsed={collapsed} handlers={handlers} />
            {/* Turn the board into a project. Self-gating: a local board, a viewer, and
                a board that is not yet an app and cannot become one all render nothing,
                so the sheet asks it nothing and the section never holds a dead row. The
                sheet closes when the drawer it opened is dismissed, not when the row is
                pressed — closing on press would unmount the drawer with it. */}
            <CanvasAppPanel
              sessionId={persistence === 'server' ? sessionId : null}
              onOpenChange={(panelOpen) => { if (!panelOpen) onClose(); }}
            />
            <button onClick={() => { onExport(); onClose(); }}><span aria-hidden>↓</span>{t('exportCanvas')}</button>
          </CanvasMenuSheet>}
      </div>
  );
});

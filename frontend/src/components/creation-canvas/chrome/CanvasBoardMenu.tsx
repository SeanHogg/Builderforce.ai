import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { CanvasAppPanel } from '@/components/apps/CanvasAppPanel';
import { CanvasMenuSheet } from '../CanvasMenuSheet';
import { CanvasBoardMenuBody } from '../CanvasBoardMenuBody';
import { useCanvasMenusSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { serverSessionOf, useCanvasBoardBridge } from '../canvasBoardBridge';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasSessionFacts } from './canvasSessionContext';
import { CanvasTemplateMenu } from './CanvasTemplateMenu';
import styles from '../styles/chrome.module.css';
import commandBarStyles from '../styles/commandBar.module.css';

/**
 * THE BOARD MENU'S SHEETS: what is done to the BOARD rather than to the work (how you are looking at it, what it is made of, what
 * it is connected to), and the template browser it opens. `placement` is where the sheet sits: `popover` beside what opened it,
 * `sheet` across a phone. `extras` are commands the host of the sheet adds to it, and `history` is for one with no other way to it.
 *
 * NO SAVE BUTTON HERE: a guest board is kept by taking an account, which the header's Saved chip already offers.
 */
export function CanvasBoardSheets({ placement, extras, history }: { placement: 'popover' | 'sheet'; extras?: React.ReactNode; history?: boolean }) {
  const t = useTranslations('creationCanvas');
  const { hostSurfaces } = useCanvasHost();
  const { persistence } = useCanvasSessionFacts();
  const sessionId = serverSessionOf(useCanvasBoardBridge());
  const { phoneViewport } = useCanvasViewSlice();
  const { moreOpen: open, closeMoreMenu: onClose } = useCanvasMenusSlice();
  return <>
    {open && <CanvasMenuSheet title={t('moreActions')} testId="canvas-more-menu" placement={placement} onClose={onClose}>
      <CanvasBoardMenuBody onDismiss={onClose} history={history} />
      {extras}
      {(phoneViewport || hostSurfaces) && persistence === 'server' && <CanvasAppPanel sessionId={sessionId} />}
    </CanvasMenuSheet>}
    <CanvasTemplateMenu />
  </>;
}

/**
 * THE BOARD MENU of a surface drawn on its own: the ••• trigger and its sheets, in the surface's row of commands. While the World is
 * on stage its bar's Tools open the same sheets (`WorldBoardMenu`), and this is not drawn: never two ••• menus in one document.
 */
export function CanvasBoardMenu() {
  const t = useTranslations('creationCanvas');
  const { phoneViewport } = useCanvasViewSlice();
  const { moreOpen: open, toggleMoreMenu: onToggle } = useCanvasMenusSlice();
  return (
      <span className={commandBarStyles.handoffGroup} data-testid="canvas-board-menu">
          <button type="button" className={styles.sessionActionButton} aria-expanded={open} aria-haspopup="menu" aria-label={t('moreActions')} title={t('moreActions')} onClick={onToggle}><Icon name="more-horizontal" size={null} /></button>
          <CanvasBoardSheets placement={phoneViewport ? 'sheet' : 'popover'} history />
      </span>
  );
}

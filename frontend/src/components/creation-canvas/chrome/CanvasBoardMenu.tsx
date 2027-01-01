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
 * THE BOARD MENU — the ••• trigger and its sheet, wherever that sheet is hosted.
 *
 * Everything in it is done to the BOARD rather than to the work: how you are looking
 * at it, what it is made of, where its history went. That is why the group it hangs
 * under on the desktop bar has a caption of its own instead of a stage's — a control
 * that answers no stage's question must not be given a stage's name, which is how the
 * old `Tools` shelf formed. The body itself, and the reasoning for what is in it, is
 * `CanvasBoardMenuBody`. It reads the board, the session and the actions itself; the template browser
 * anchors against this same group.
 *
 * ── ONE HOST AT A TIME ──────────────────────────────────────────────────────────
 * On a desktop it is contributed to the command bar's `Board` group. A phone does not
 * draw that bar, so this whole node is handed to the canvas app bar instead. Passed to
 * exactly one of the two (`phoneViewport`), never rendered in both and hidden in one:
 * `display:none` would leave two ••• buttons and two sheets in one document.
 */
export function CanvasBoardMenu() {
  const t = useTranslations('creationCanvas');
  const { hostSurfaces } = useCanvasHost();
  const { persistence } = useCanvasSessionFacts();
  const sessionId = serverSessionOf(useCanvasBoardBridge());
  const { phoneViewport } = useCanvasViewSlice();
  const { moreOpen: open, toggleMoreMenu: onToggle, closeMoreMenu: onClose } = useCanvasMenusSlice();
  return (
      <span className={commandBarStyles.handoffGroup} data-testid="canvas-board-menu">
          <button type="button" className={styles.sessionActionButton} aria-expanded={open} aria-haspopup="menu" aria-label={t('moreActions')} title={t('moreActions')} onClick={onToggle}><Icon name="more-horizontal" size={null} /></button>
          {/* NO SAVE BUTTON HERE: a guest board is kept by taking an account, and the
              header's CTA already becomes "Keep your work" the moment this browser holds
              a local board. The pill SAYS where the board lives; saying it is not the
              same as offering it twice. */}
          {open && <CanvasMenuSheet
            title={t('moreActions')}
            testId="canvas-more-menu"
            // The SAME node, two hosts: anchored above the command bar's ••• on a
            // desktop, and a full-width sheet under the canvas app bar on a phone —
            // where "above the button that opened me" would be off the top of the
            // screen, because that button is in the top bar rather than the bottom one.
            placement={phoneViewport ? 'sheet' : 'popover'}
            onClose={onClose}
          >
            {/* ONE body, two hosts — `CanvasBoardMenuBody`. Its phone-only session-action
                section is gone: it carried what a 360px command bar could not fit, and
                that bar is not drawn at this width any more. */}
            <CanvasBoardMenuBody onDismiss={onClose} />
            {(phoneViewport || hostSurfaces) && persistence === 'server' && <CanvasAppPanel sessionId={sessionId} />}
          </CanvasMenuSheet>}
          <CanvasTemplateMenu />
      </span>
  );
}

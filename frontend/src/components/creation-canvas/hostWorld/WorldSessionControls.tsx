import { createPortal } from 'react-dom';
import { CanvasInviteSheet } from '../chrome/CanvasInviteSheet';
import { SessionHeaderParts } from '../chrome/SessionHeaderParts';
import shell from '../CreationCanvas.module.css';
import styles from './worldSessionControls.module.css';

/**
 * The session's parts of the World's ONE header where the host's World draws that header itself: saved and people, the same
 * pieces as on the page's header (`CanvasHeaderRegion`). What acts on the board is in the World's tools. The sheet Share opens stands
 * over the page, not in the row: its button is the session's (`BoardAgentWorld`), and the project menu closes when its Share is pressed.
 */
export function WorldSessionControls() {
  return <>
    <SessionHeaderParts />
    {createPortal(<div className={`${shell.canvasPortal} ${styles.sheet}`} data-menus="down"><CanvasInviteSheet /></div>, document.body)}
  </>;
}

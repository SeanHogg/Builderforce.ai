import { useCallback, useEffect, useState } from 'react';

/** State for the invite sheet, the board menu and the phone actions sheet. */
export function useCanvasChromeMenus(initialShareOpen: boolean) {
  const [shareOpen, setShareOpen] = useState(initialShareOpen);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Re-apply a share link to an already mounted board.
    if (initialShareOpen) setShareOpen(true);
  }, [initialShareOpen]);
  const [moreOpen, setMoreOpen] = useState(false);
  /** The phone's actions sheet — the one that IS the command bar at that width. Its own
   *  flag for the reason `realOpen` has one: three sheets, three presses. */
  const [actionsOpen, setActionsOpen] = useState(false);
  const closeActionsSheet = useCallback(() => setActionsOpen(false), []);
  const toggleActionsSheet = useCallback(() => setActionsOpen((open) => !open), []);
  const closeMoreMenu = useCallback(() => setMoreOpen(false), []);
  const toggleMoreMenu = useCallback(() => { setMoreOpen((value) => !value); setShareOpen(false); }, []);
  const closeShareSheet = useCallback(() => setShareOpen(false), []);
  /** Every session action closes the sheet it was pressed from — see `useCanvasSessionActionHandlers`. */
  const closeActionMenus = useCallback(() => { setMoreOpen(false); setActionsOpen(false); }, []);
  return {
    shareOpen, setShareOpen, closeShareSheet,
    moreOpen, setMoreOpen, closeMoreMenu, toggleMoreMenu,
    actionsOpen, closeActionsSheet, toggleActionsSheet,
    closeActionMenus,
  };
}

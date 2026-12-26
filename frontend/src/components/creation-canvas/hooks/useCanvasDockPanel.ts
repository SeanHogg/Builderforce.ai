import { useCallback, useState } from 'react';
import type { CanvasDockPanel } from '../CanvasBoardMenuBody';

/** What was opened in the one panel: a dock (left of a flat board, or in the World's side panel) or a board card (the World's only). */
type OpenPanel = { dock: CanvasDockPanel; card?: never } | { card: string; dock?: never };

/**
 * THE owner of what is open in the World's side panel over its surface, and of the left dock beside a flat board: ONE thing at a
 * time, so opening a card replaces the dock and the other way round. With nothing open here the panel shows the surface itself
 * (the Board, the App, …).
 *
 * The left dock holds ONE panel at a time. Six booleans used to stack panels
 * invisibly at the same coordinates; one value cannot express that, so exclusivity is the
 * data model, not a rule each toggle remembers.
 *
 * `outlineHighlightIds` is the board half of the outline panel's search: while a query is
 * active, everything NOT in its result set dims, so the query reads as a map rather than
 * only a list. Gated on the open panel by its readers rather than cleared on unmount.
 */
export function useCanvasDockPanel() {
  const [open, setOpen] = useState<OpenPanel | null>(null);
  const dockPanel = open?.dock ?? null;
  const openCardId = open?.card ?? null;
  // Closing one never closes the other: a card that has just replaced the dock survives the dock's own close.
  const setDockPanel = useCallback((dock: CanvasDockPanel | null) => setOpen((current) => (dock ? { dock } : current?.dock ? null : current)), []);
  const setOpenCardId = useCallback((card: string | null) => setOpen((current) => (card ? { card } : current?.card ? null : current)), []);
  /** Whatever is open here gives the panel back to the surface under it. */
  const clearOpenPanel = useCallback(() => setOpen(null), []);
  const [outlineHighlightIds, setOutlineHighlightIds] = useState<ReadonlySet<string> | null>(null);
  const toggleDockPanel = useCallback((panel: CanvasDockPanel) => setOpen((current) => (current?.dock === panel ? null : { dock: panel })), []);
  const closeDockPanel = useCallback(() => setDockPanel(null), [setDockPanel]);
  return { dockPanel, setDockPanel, outlineHighlightIds, setOutlineHighlightIds, toggleDockPanel, closeDockPanel, openCardId, setOpenCardId, clearOpenPanel };
}

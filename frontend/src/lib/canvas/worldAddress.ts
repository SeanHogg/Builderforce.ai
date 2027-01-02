// No `'use client'`: this module exports hooks, not a component, so a directive marks no boundary.

/**
 * The World a page is open over. A page of the workbench stands in the World's left panel, so the World on show is the one the
 * person was in: the session they had open, or the whole World, which a page opened by its own address stands over too. Everything
 * that used to ask the address "which screen is this" asks here, and the address itself goes on naming the page.
 */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useRefusal } from '@/lib/accountRoutes';
import { hasWorldHeader, isBoardRoute, isWorldRoute, namesAnotherBoard, panelOpen } from '@/lib/workbenchPolicy';
import { useOptionalActiveCanvas } from './ActiveCanvasContext';
import { CANVAS_ROUTE, canvasSessionPath } from './canvasHost';

/** The World address this tab was at last; null before the first. It says nothing new while a page is open, so nobody subscribes. */
let last: string | null = null;

/** Notes the World address the person is at; a page's address is none. */
export function rememberWorld(pathname: string): void {
  if (isWorldRoute(pathname) || isBoardRoute(pathname)) last = pathname;
}

/** Whether the person came to the page on show from this board. */
export const cameFromBoard = (sessionId: string): boolean => last !== null && isBoardRoute(last) && !namesAnotherBoard(last, sessionId);

/**
 * The address of the World on show at `pathname`: itself on a World route, the one behind a page that is open over it, null where
 * there is none. `board` is the session on the stage.
 */
export function worldBehind(pathname: string, { hosted, refused, board }: { hosted: boolean; refused: boolean; board: string | null }): string | null {
  if (hasWorldHeader(pathname)) return pathname;
  if (!hosted || refused || !panelOpen(pathname)) return null;
  return board !== null && cameFromBoard(board) ? canvasSessionPath(board) : CANVAS_ROUTE;
}

export function useWorldAddress(): string | null {
  const pathname = usePathname() ?? '';
  const canvas = useOptionalActiveCanvas();
  const refused = useRefusal()(CANVAS_ROUTE) !== null;
  return worldBehind(pathname, { hosted: canvas?.stageHosted ?? false, refused, board: canvas?.active?.sessionId ?? null });
}

/** The address whose screen is on show: the World's while a page is open over it, else the page's own. */
export function useShownRoute(): string {
  const pathname = usePathname() ?? '';
  return useWorldAddress() ?? pathname;
}

/** Keeps the last World address, for the shell. */
export function useRememberWorld(): void {
  const pathname = usePathname() ?? '';
  useEffect(() => rememberWorld(pathname), [pathname]);
}

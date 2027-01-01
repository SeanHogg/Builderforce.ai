import { useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { CANVAS_ROUTE, canvasSessionPath } from '@/lib/canvas/canvasHost';
import { lensForRoute } from '@/lib/canvasLens';
import { readLastCanvas } from '@/lib/pendingWork';

const subscribe = () => () => undefined;
const lastBoard = () => readLastCanvas()?.sessionId ?? null;
const unknownYet = () => null;

/**
 * Whether the World is on screen, and the way to it when it is not: the board on stage, else the one this person last had
 * open, else the page that starts one.
 */
export function useWorldDoor(): { onWorld: boolean; href: string } {
  const pathname = usePathname() || '';
  const active = useOptionalActiveCanvas()?.active?.sessionId ?? null;
  const last = useSyncExternalStore(subscribe, lastBoard, unknownYet);
  const board = active ?? last;
  return { onWorld: lensForRoute(pathname) !== null, href: board ? canvasSessionPath(board) : CANVAS_ROUTE };
}

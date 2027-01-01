import { useSessionName } from '@/lib/useSessionName';
import { useCanvasViewSlice } from './canvasBoardSlices';

/**
 * The name of the board on screen as a person reads it: the one somebody gave it, else the default in their own language. The title in
 * the board's state stays what the board and its room hold, so the translated default is never stored or sent.
 */
export function useShownBoardName(): string {
  return useSessionName()(useCanvasViewSlice().title);
}

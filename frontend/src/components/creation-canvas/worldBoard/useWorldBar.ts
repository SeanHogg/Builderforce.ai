/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import type { CanvasSessionActionId } from '@/lib/canvasSessionActions';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useCanvasDrawingSlice, useCanvasLiveSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useGroundOnStage } from '../stage/useGroundOnStage';
import { useWorldOnStage } from '../stage/useWorldOnStage';

/** Under this width an open place takes the bar's room, so the bar is put away; from here it stands beside it (the mockup's 1150px). */
const NO_ROOM_BESIDE = '(max-width: 1149px)';

/** The session actions the bar and its Tools have while it is drawn, so nothing else has them as well. */
export const WORLD_BAR_ACTIONS: readonly CanvasSessionActionId[] = ['draw', 'undo', 'redo', 'run', 'present', 'outcomes', 'walkthrough', 'call', 'standup', 'talktrack', 'prove', 'publish'];

export interface WorldBarPlace {
  /** The World is on stage, so the bar is its: drawn, or put away for something that takes its room. */
  onStage: boolean;
  drawn: boolean;
  /** The ground itself is what is being worked on, so what acts on the ground is in the bar too. */
  ground: boolean;
}

/**
 * Where the World's bar is, for the bar itself and for whoever holds what it does not (the phone's "+" sheet). It gives way to the
 * pen's own tray, to a presentation, and where there is no room beside it to an open place: a surface, a card or a dock.
 */
export function useWorldBar(): WorldBarPlace {
  const onStage = useWorldOnStage();
  const ground = useGroundOnStage();
  const { phoneViewport } = useCanvasViewSlice();
  const { presentMode } = useCanvasLiveSlice();
  const { drawing } = useCanvasDrawingSlice();
  const { openCardId, dockPanel } = useSessionDockSlice();
  const narrow = useMediaQuery(NO_ROOM_BESIDE) || phoneViewport;
  const placeOpen = !ground || Boolean(openCardId || dockPanel);
  return { onStage, drawn: onStage && !drawing && !presentMode && !(placeOpen && narrow), ground };
}

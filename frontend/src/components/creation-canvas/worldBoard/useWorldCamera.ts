/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useRef } from 'react';
import { areaHolds, groundRectOfArea, type WorldCamera } from '@builderforce/knowledge-graph-view';
import { useCanvasFlowRefs, useCanvasRefsSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import type { CreationFlowNode } from '../CreationNode';
import { useLatestRef } from '../hooks/useLatestRef';
import { useBoardPlace, type BoardPlace } from './boardPlace';
import { isWorldOpening, viewHoldsSomething, worldBoardCamera } from './worldBoardCamera';

const sizeOf = (el: Element | null) => ({ width: el?.clientWidth ?? 0, height: el?.clientHeight ?? 0 });

/** Looks over a session's ground as a person enters it. */
function enter(world: WorldCamera | null, area: NonNullable<BoardPlace['area']>): void {
  if (world?.enter) world.enter(groundRectOfArea(area)); else world?.focus(groundRectOfArea(area));
}

/**
 * Puts the World's camera behind the canvas's ONE camera (`useBoardCamera`) while its ground is on show, and opens the World where
 * the board says to: at the object somebody asked for before the ground was there, else where this person left it, else on its session's
 * ground. A session entered in the World itself opens on its ground, wherever it was left. It waits until it is known where the board
 * stands. A stored camera is in screen px, so on a phone it can look past every object: there the objects are framed instead, and so they are on any screen
 * where it has nothing in view (left on a phone, opened on a desktop). Returns the stable listener the World tells its camera to.
 * `forgetView` (keep it between renders) drops the stored view: the board has none from then on.
 */
export function useWorldCamera(nodes: readonly CreationFlowNode[], forgetView?: () => void): (camera: WorldCamera | null) => void {
  const { worldCameraRef, flowWrapRef } = useCanvasFlowRefs();
  const { pendingViewportRef, pendingFocusRef } = useCanvasRefsSlice();
  const { cameraStored, phoneViewport } = useCanvasViewSlice();
  const shown = useLatestRef(nodes);
  const phone = useLatestRef(phoneViewport);
  const stands = useBoardPlace();
  const place = useLatestRef(stands);
  /** The World whose camera this is, and the session's area it was last opened on. */
  const taken = useRef<{ world: WorldCamera | null; area: BoardPlace['area'] }>({ world: null, area: null });

  const stageSize = useCallback(() => sizeOf(flowWrapRef.current), [flowWrapRef]);
  /** The World's own stage in it, over its timeline. */
  const worldSize = useCallback(() => sizeOf(flowWrapRef.current?.querySelector('[data-stage]') ?? flowWrapRef.current), [flowWrapRef]);
  const openThere = useCallback(() => {
    const camera = worldCameraRef?.current;
    // A stored view is in the board's px: until the board's place is known it would look at other ground.
    if (!camera || !place.current.known) return;
    const { area, auto } = place.current, was = taken.current.area;
    taken.current.area = area;
    // Entering always ends over the session's ground; only a page opened here goes back to the view that was left.
    if (area && taken.current.world?.arriving && pendingViewportRef) pendingViewportRef.current = null;
    // An opening of the World that was kept as this session's view is none: the session is entered, and there is no view of it from now on.
    if (pendingViewportRef?.current && isWorldOpening(pendingViewportRef.current, stageSize(), place.current)) {
      pendingViewportRef.current = null;
      forgetView?.();
    }
    const asked = pendingFocusRef?.current, left = pendingViewportRef?.current;
    if (asked ? !shown.current.some((node) => node.id === asked) : !left || !shown.current.length) {
      // Nothing to open at, or not yet: the session's own ground, and there again when it was laid somewhere else.
      if (area && (!was || (auto && !areaHolds(area, was)))) enter(taken.current.world, area);
      return;
    }
    if (pendingFocusRef) pendingFocusRef.current = null;
    if (pendingViewportRef) pendingViewportRef.current = null;
    if (asked) camera.focusObjects([asked]);
    else if (left && !phone.current && viewHoldsSomething(left, stageSize(), shown.current, worldSize(), place.current)) camera.show(left);
    else if (area) enter(taken.current.world, area);
    else camera.fit();
  }, [forgetView, pendingFocusRef, pendingViewportRef, phone, place, shown, stageSize, worldCameraRef, worldSize]);

  const loaded = nodes.length > 0;
  useEffect(openThere, [cameraStored, loaded, openThere, stands]);
  useEffect(() => () => { if (worldCameraRef) worldCameraRef.current = null; }, [worldCameraRef]);
  return useCallback((world) => {
    if (!worldCameraRef) return;
    if (world && world !== taken.current.world) taken.current = { world, area: null };
    worldCameraRef.current = world && worldBoardCamera(world, () => shown.current, stageSize, () => place.current);
    openThere();
  }, [openThere, place, shown, stageSize, worldCameraRef]);
}

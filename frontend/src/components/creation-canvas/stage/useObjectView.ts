/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useMemo, type ReactNode } from 'react';
import type { ObjectReadings, ObjectViewModel } from '@builderforce/knowledge-graph-view';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useContributedSurfaceActions, type CanvasSurfaceContribution } from '../canvasSurfaceActions';
import { useLatestRef } from '../hooks/useLatestRef';
import { useObjectPanelTabs } from './useObjectPanelTabs';
import { withTools } from './useSurfacePanelView';

interface ObjectViewFrame {
  title: string;
  onClose: () => void;
  /** Where the shared panel hands its page frame; the host's kept-alive surface is laid over it (`ObjectKeepAlive`). */
  bodySlot: (frame: HTMLElement | null) => void;
  readings?: ObjectReadings | undefined;
  /** Renames the open object (its card's title). Absent ⇒ the title is read-only. */
  onRename?: ((title: string) => void) | undefined;
  /** The open object's own tools (`useObjectChrome`), in the panel's foot: the row above the page is its address. */
  tools?: ReactNode;
}

/**
 * The World object panel's model (`ObjectViewModel`) from what the open site contributed (`useCanvasSurfaceActions`). Pure: the
 * site's run state becomes the panel's ONE Play/Stop (and, through the shell, a lot's or kiosk's Run in the world), its publish
 * flow the panel's Publish, its preview toolbar the address row, its status (runner phase, a failure) the row's status and its foot (else its bar controls) the panel's foot.
 */
export function objectViewOf(contribution: CanvasSurfaceContribution, frame: ObjectViewFrame): ObjectViewModel {
  const { run, publish } = contribution;
  const live = run?.phase === 'live';
  const toggle = run?.toggle;
  return {
    title: frame.title,
    onClose: frame.onClose,
    bodySlot: frame.bodySlot,
    running: live,
    starting: Boolean(run?.active) && !live,
    runnable: run !== undefined,
    ...(toggle ? (run?.active ? { onStop: toggle } : { onRun: toggle }) : {}),
    ...(publish ? { onPublish: publish.run, publishActive: publish.active } : {}),
    ...(contribution.kind ? { kind: contribution.kind } : {}),
    ...(contribution.liveUrl ? { url: contribution.liveUrl } : {}),
    ...(frame.readings ? { readings: frame.readings } : {}),
    ...(frame.onRename ? { onRename: frame.onRename } : {}),
    ...(contribution.previewToolbar ? { toolbar: contribution.previewToolbar } : {}),
    ...(contribution.status ? { status: contribution.status } : {}),
    foot: withTools(contribution.foot ?? contribution.controls, frame.tools),
  };
}

/** The open object's model while `open`, else undefined (the World shows no object panel). */
export function useObjectView({ open, title, tools, onRename, onClose, setSurface, bodySlot }: {
  open: boolean;
  title: string;
  tools?: ReactNode;
  onRename?: ((title: string) => void) | undefined;
  onClose: () => void;
  setSurface: (surface: CanvasSurfaceId) => void;
  bodySlot: (frame: HTMLElement | null) => void;
}): ObjectViewModel | undefined {
  const contribution = useContributedSurfaceActions();
  const readings = useObjectPanelTabs(setSurface);
  // The canvas's exit is rebuilt every render; the panel gets one stable close that always runs the latest.
  const latestClose = useLatestRef(onClose);
  const close = useCallback(() => latestClose.current(), [latestClose]);
  return useMemo(
    () => (open ? objectViewOf(contribution, { title, onClose: close, bodySlot, readings, onRename, tools }) : undefined),
    [open, contribution, title, close, bodySlot, readings, onRename, tools],
  );
}

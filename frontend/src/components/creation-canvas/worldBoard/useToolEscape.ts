/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useEscapeLayer } from '@/lib/escapeLayers';
import { useCanvasDrawingSlice } from '../canvasBoardSlices';

/**
 * Escape puts down what is in hand over the ground, the pen or the selecting box, before it lets the selection go
 * (`useCanvasPresentation`). A stroke or a box under way is called off first (`fieldGestures`). Connect and an object that waits
 * for its spot say what they wait for on the ground, and leave from there (`FieldNotice`).
 */
export function useToolEscape(): void {
  const { drawing, setDrawing, canvasGesture, setCanvasGesture } = useCanvasDrawingSlice();
  useEscapeLayer(Boolean(drawing), () => setDrawing(null), 'mode');
  useEscapeLayer(canvasGesture === 'select', () => setCanvasGesture('pan'), 'mode');
}

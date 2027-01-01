/** An object chosen in the palette that waits for the spot it is put on: the World shows its outline under the pointer. */
import { useCallback, useState } from 'react';
import type { PaletteChoice } from '@/lib/canvasStencils';
import type { CreationObjectKind } from '../types';
import { canvasKindFootprint } from '@builderforce/creation-canvas-contract';

export interface CanvasPlacing {
  choice: PaletteChoice;
  kind: CreationObjectKind;
  /** The step's or the stencil's own name; absent ⇒ the kind's. */
  title?: string;
  /** Board px. */
  size: { width: number; height: number };
}

export function useCanvasPlacing() {
  const [placing, setPlacing] = useState<CanvasPlacing | null>(null);
  const armPlacing = useCallback(({ size, ...waiting }: Omit<CanvasPlacing, 'size'> & { size?: CanvasPlacing['size'] | undefined }) => {
    setPlacing({ ...waiting, size: size ?? canvasKindFootprint(waiting.kind) });
  }, []);
  const cancelPlacing = useCallback(() => setPlacing(null), []);
  return { placing, armPlacing, cancelPlacing };
}

import { createOptionalContext } from './canvasSliceContext';

export type CanvasDiagnosticsBuilder = () => string | Promise<string>;

/** The current canvas's diagnostic report, shared by its composer placements: its provider, and its read (null outside a canvas). */
export const [CanvasDiagnosticsProvider, useCanvasDiagnosticsBuilder] = createOptionalContext<CanvasDiagnosticsBuilder>();

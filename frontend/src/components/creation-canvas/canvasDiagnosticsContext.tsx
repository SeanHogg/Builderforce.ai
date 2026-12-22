import { createOptionalContext } from './canvasSliceContext';

export type CanvasDiagnosticsBuilder = () => string | Promise<string>;

/**
 * The current canvas's ONE diagnostics report: `buildDiagnostics` assembles it, and
 * `copyDiagnostics` puts it on the clipboard and says so in a toast — called by the canvas's
 * only diagnostics control, "Copy diagnostics" in the Brain panel's ••• menu.
 */
export interface CanvasDiagnostics {
  buildDiagnostics: CanvasDiagnosticsBuilder;
  copyDiagnostics: () => Promise<void>;
}

/** Its provider, and its read (null outside a canvas). */
export const [CanvasDiagnosticsProvider, useCanvasDiagnosticsReport] = createOptionalContext<CanvasDiagnostics>();

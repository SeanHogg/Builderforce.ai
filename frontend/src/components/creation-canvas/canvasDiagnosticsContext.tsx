import { createContext, useContext } from 'react';

export type CanvasDiagnosticsBuilder = () => string | Promise<string>;

const CanvasDiagnosticsContext = createContext<CanvasDiagnosticsBuilder | null>(null);
export const CanvasDiagnosticsProvider = CanvasDiagnosticsContext.Provider;

/** The current canvas's diagnostic report, shared by its composer placements. */
export function useCanvasDiagnosticsBuilder() {
  return useContext(CanvasDiagnosticsContext);
}

import { createContext, useContext, type ReactNode } from 'react';
import { useBuildCanvasRuntime } from './hooks/useBuildCanvasRuntime';

/** What the canvas derives from the board and the session — see `useBuildCanvasRuntime`. */
export type CanvasRuntime = ReturnType<typeof useBuildCanvasRuntime>;

const CanvasRuntimeContext = createContext<CanvasRuntime | null>(null);

/** The raw provider, for a test that already holds the value. */
export const CanvasRuntimeValueProvider = CanvasRuntimeContext.Provider;

/** Derives the runtime once (it sits under the board, history, session and host providers) and publishes it to the actions and the regions. */
export function CanvasRuntimeProvider({ children }: { children: ReactNode }) {
  const runtime = useBuildCanvasRuntime();
  return <CanvasRuntimeContext.Provider value={runtime}>{children}</CanvasRuntimeContext.Provider>;
}

export function useCanvasRuntime(): CanvasRuntime {
  const value = useContext(CanvasRuntimeContext);
  if (!value) throw new Error('useCanvasRuntime must be read inside CanvasRuntimeProvider');
  return value;
}

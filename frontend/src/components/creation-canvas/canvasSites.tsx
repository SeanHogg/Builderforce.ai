import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { useSitePublish } from './hooks/useSitePublish';
import type { CanvasInspectorValue } from './inspector/inspectorContext';

/**
 * The sites/publish context: THE ONE site publish dispatcher (`useSitePublish`), read by whichever region
 * publishes — the phase bar, the Launch door, the object panel — instead of being carried down as a prop. It also
 * carries the inspector's board (`inspectorValue`), which is assembled from the very same publish and build actions.
 */
export interface CanvasSitesValue {
  publishSite: ReturnType<typeof useSitePublish>;
  inspectorValue: CanvasInspectorValue;
}

const CanvasSitesContext = createContext<CanvasSitesValue | null>(null);

export function CanvasSitesProvider({ publishSite, inspectorValue, children }: CanvasSitesValue & { children: ReactNode }) {
  const value = useMemo(() => ({ publishSite, inspectorValue }), [inspectorValue, publishSite]);
  return <CanvasSitesContext.Provider value={value}>{children}</CanvasSitesContext.Provider>;
}

export function useCanvasSites(): CanvasSitesValue {
  const value = useContext(CanvasSitesContext);
  if (!value) throw new Error('useCanvasSites must be used inside <CanvasSitesProvider>');
  return value;
}
